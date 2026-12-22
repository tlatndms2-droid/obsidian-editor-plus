// Easy Markdown 표기 해석 (순수 함수). 화면 그리기·명령·읽기 모드가 모두 이 결과를 쓴다.
//
// 새 표기 (PLAN.md 9단계)
//   글자색 !!#hex:글!!   하이라이트 ==#hex:글==   밑줄 __#hex:글__   (중첩 가능)
//   윗주 {단어|뜻} {#hex:단어|뜻}   툴팁 {단어?설명} {#hex:단어?설명}   진행 막대 {70%}
// 예전 표기 (easy-markdown 0.3.0): {{색:글}} {{색=글}} {{색~글}} {{색_글}}, 색은 #hex 또는 빨강 같은 이름.

export type MarkKind = "fg" | "hl" | "ul";

export const MARK_DELIMITER: Record<MarkKind, string> = { fg: "!!", hl: "==", ul: "__" };
const KIND_OF_DELIMITER: Record<string, MarkKind> = { "!!": "fg", "==": "hl", "__": "ul" };

export interface MarkNode {
	type: "mark";
	kind: MarkKind;
	legacy: boolean;
	// 예전 형광펜 {{색~글}}: 늘 아래 절반으로 그린다.
	half: boolean;
	color: string;
	from: number;
	to: number;
	// 안의 글 자리
	textFrom: number;
	textTo: number;
	// 새 표기의 "#hex:" 자리 (편집 화면에서 ● 하나로 보이는 곳). 예전 표기는 색 이름/코드 자리.
	colorFrom: number;
	colorTo: number;
}

export interface WordNode {
	type: "ruby" | "tooltip";
	from: number;
	to: number;
	color: string | null;
	colorFrom: number;
	colorTo: number;
	word: string;
	note: string;
}

export interface ProgressNode {
	type: "progress";
	from: number;
	to: number;
	value: number;
	digits: string;
}

export type WidgetNode = WordNode | ProgressNode;
export type EasyNode = MarkNode | WidgetNode;

// 예전 이름 색. 팔레트와 따로 둔다 (팔레트를 고쳐도 예전 글 색은 그대로).
export const LEGACY_COLORS: Record<string, string> = {
	빨강: "#e5534b",
	주황: "#e8832a",
	노랑: "#d4a017",
	초록: "#4f9a3a",
	파랑: "#3b82d6",
	보라: "#8b6fd6",
	회색: "#8a8a85",
};

const HEX_SRC = "#[0-9a-fA-F]{3,8}";
const COLOR_AFTER_RE = new RegExp(`^(${HEX_SRC}):`);
const LEGACY_COLOR_SRC = `(${Object.keys(LEGACY_COLORS).join("|")}|${HEX_SRC})`;
// 예전 색 효과 안의 글: 중괄호 없는 글 + 한 단계 중첩 {{…}}
const LEGACY_TEXT_SRC = "((?:[^{}\\n]|\\{\\{[^{}\\n]*\\}\\})+)";
const LEGACY_MARK_SRC = `\\{\\{${LEGACY_COLOR_SRC}([:=~_])${LEGACY_TEXT_SRC}\\}\\}`;
const LEGACY_KIND: Record<string, MarkKind> = { ":": "fg", "=": "hl", "~": "hl", "_": "ul" };

// 편집 중에는 뜻·설명이 비어도 그린다(막 만든 칸). 읽기 모드는 easy-markdown처럼 빈 것은 글 그대로.
const OPT_COLOR_SRC = `(?:(${HEX_SRC}):)?`;
const RUBY_SRC = `\\{${OPT_COLOR_SRC}([^{}|?\\n]+)\\|([^{}\\n]*)\\}`;
const TOOLTIP_SRC = `\\{${OPT_COLOR_SRC}([^{}|?\\n]+)\\?([^{}\\n]*)\\}`;
const PROGRESS_SRC = "\\{(\\d{0,3})%\\}";

export function resolveColor(color: string): string {
	return LEGACY_COLORS[color] ?? color;
}

// 한 줄을 읽어 꾸밈 자리를 모두 돌려준다(시작 자리 순, 바깥 것이 먼저).
export function parseLine(text: string): EasyNode[] {
	const widgets = findWidgets(text);
	const code = findCodeSpans(text);
	const skip = [...widgets.map((w) => [w.from, w.to] as [number, number]), ...code];
	const nodes: EasyNode[] = [...widgets, ...findLegacyMarks(text), ...findNewMarks(text, skip)];
	nodes.sort((a, b) => a.from - b.from || b.to - a.to);
	return nodes;
}

export function findMarks(text: string): MarkNode[] {
	return parseLine(text).filter((n): n is MarkNode => n.type === "mark");
}

function findWidgets(text: string): WidgetNode[] {
	const found: WidgetNode[] = [];
	const addWord = (type: "ruby" | "tooltip", src: string) => {
		const re = new RegExp(src, "g");
		let m: RegExpExecArray | null;
		while ((m = re.exec(text))) {
			const from = m.index;
			const colorFrom = from + 1;
			const colorTo = m[1] ? colorFrom + m[1].length + 1 : colorFrom;
			found.push({ type, from, to: from + m[0].length, color: m[1] ?? null, colorFrom, colorTo, word: m[2], note: m[3] });
		}
	};
	addWord("ruby", RUBY_SRC);
	addWord("tooltip", TOOLTIP_SRC);
	const re = new RegExp(PROGRESS_SRC, "g");
	let m: RegExpExecArray | null;
	while ((m = re.exec(text))) {
		const value = Math.min(100, parseInt(m[1] || "0", 10));
		found.push({ type: "progress", from: m.index, to: m.index + m[0].length, value, digits: m[1] });
	}
	// 겹치면 앞의 것만
	found.sort((a, b) => a.from - b.from);
	const out: WidgetNode[] = [];
	for (const w of found) if (!out.some((o) => o.from < w.to && w.from < o.to)) out.push(w);
	return out;
}

function findCodeSpans(text: string): [number, number][] {
	const spans: [number, number][] = [];
	const re = /(`+)[^`]*?\1/g;
	let m: RegExpExecArray | null;
	while ((m = re.exec(text))) spans.push([m.index, m.index + m[0].length]);
	return spans;
}

function findLegacyMarks(text: string): MarkNode[] {
	const out: MarkNode[] = [];
	const re = new RegExp(LEGACY_MARK_SRC, "g");
	let m: RegExpExecArray | null;
	while ((m = re.exec(text))) {
		const from = m.index;
		const colorFrom = from + 2;
		const colorTo = colorFrom + m[1].length;
		const textFrom = colorTo + 1;
		out.push({
			type: "mark",
			kind: LEGACY_KIND[m[2]],
			legacy: true,
			half: m[2] === "~",
			color: resolveColor(m[1]),
			from,
			to: from + m[0].length,
			textFrom,
			textTo: textFrom + m[3].length,
			colorFrom,
			colorTo,
		});
		// 중첩된 안쪽 것도 찾도록 한 칸씩 전진
		re.lastIndex = from + 1;
	}
	return out;
}

interface OpenMark {
	kind: MarkKind;
	from: number;
	color: string;
	colorTo: number;
}

// 기호를 왼쪽부터 읽으며 쌓는다. 색 정보(#hex:)가 붙은 여는 기호만 꾸밈으로 연다.
// 같은 종류가 열려 있으면 그 기호는 닫는 기호다. 색 없는 ==글==, 정말!! 같은 것은 건너뛴다.
function findNewMarks(text: string, skip: [number, number][]): MarkNode[] {
	const out: MarkNode[] = [];
	const stack: OpenMark[] = [];
	let i = 0;
	while (i < text.length - 1) {
		const skipped = skip.find(([s, e]) => s <= i && i < e);
		if (skipped) {
			i = skipped[1];
			continue;
		}
		const kind = KIND_OF_DELIMITER[text.slice(i, i + 2)];
		if (!kind) {
			i++;
			continue;
		}
		let openIndex = -1;
		for (let k = stack.length - 1; k >= 0; k--) if (stack[k].kind === kind) { openIndex = k; break; }
		if (openIndex >= 0) {
			const open = stack[openIndex];
			stack.length = openIndex;
			out.push({
				type: "mark",
				kind,
				legacy: false,
				half: false,
				color: open.color,
				from: open.from,
				to: i + 2,
				textFrom: open.colorTo,
				textTo: i,
				colorFrom: open.from + 2,
				colorTo: open.colorTo,
			});
			i += 2;
			continue;
		}
		const color = COLOR_AFTER_RE.exec(text.slice(i + 2));
		if (color) {
			const colorTo = i + 2 + color[0].length;
			stack.push({ kind, from: i, color: color[1], colorTo });
			i = colorTo;
			continue;
		}
		i += 2;
	}
	return out;
}

// ───── 쓰기 ─────

// 고치는 글(뜻·설명·숫자)의 줄 안 자리
export function fieldRange(node: WidgetNode): [number, number] {
	if (node.type === "progress") return [node.from + 1, node.from + 1 + node.digits.length];
	return [node.to - 1 - node.note.length, node.to - 1];
}

export function wrapMark(kind: MarkKind, hex: string, text: string): string {
	const d = MARK_DELIMITER[kind];
	return `${d}${hex}:${text}${d}`;
}

// [from, to]를 감싸는 가장 안쪽의 그 종류 꾸밈.
export function findMarkAround(line: string, from: number, to: number, kind: MarkKind): MarkNode | null {
	let best: MarkNode | null = null;
	for (const n of findMarks(line)) {
		if (n.kind !== kind || n.from > from || to > n.to) continue;
		if (!best || n.to - n.from < best.to - best.from) best = n;
	}
	return best;
}

export interface Change {
	from: number;
	to: number;
	insert: string;
	// 바꾼 뒤 고른 글이 놓일 자리(줄 안 글자 위치)
	selectFrom: number;
	selectTo: number;
}

// 꾸밈 안에 들어갈 수 없는 글: 줄바꿈, 같은 기호.
function canWrap(kind: MarkKind, text: string): boolean {
	return text.length > 0 && !text.includes("\n") && !text.includes(MARK_DELIMITER[kind]);
}

// 고른 범위가 다른 꾸밈의 기호를 반만 걸치는지(감싸면 표기가 깨진다).
function cutsNode(line: string, from: number, to: number): boolean {
	return parseLine(line).some((n) => {
		const contains = from <= n.from && n.to <= to;
		const outside = to <= n.from || n.to <= from;
		const inText = n.type === "mark" && n.textFrom <= from && to <= n.textTo;
		return !contains && !outside && !inText;
	});
}

// 고른 글에 색을 입힌다. 이미 그 종류 꾸밈 안이면 색만 바꾼다. 입힐 수 없으면 null.
export function applyColor(line: string, from: number, to: number, kind: MarkKind, hex: string): Change | null {
	const mark = findMarkAround(line, from, to, kind);
	if (mark) {
		const text = line.slice(mark.textFrom, mark.textTo);
		if (mark.legacy) {
			// 예전 표기는 새 표기로 바꿔 쓴다
			const insert = wrapMark(kind, hex, text);
			const textFrom = mark.from + 2 + hex.length + 1;
			return { from: mark.from, to: mark.to, insert, selectFrom: textFrom, selectTo: textFrom + text.length };
		}
		const insert = `${hex}:`;
		const shift = insert.length - (mark.colorTo - mark.colorFrom);
		return { from: mark.colorFrom, to: mark.colorTo, insert, selectFrom: mark.textFrom + shift, selectTo: mark.textTo + shift };
	}
	const text = line.slice(from, to);
	if (!canWrap(kind, text) || cutsNode(line, from, to)) return null;
	const textFrom = from + 2 + hex.length + 1;
	return { from, to, insert: wrapMark(kind, hex, text), selectFrom: textFrom, selectTo: textFrom + text.length };
}

// 고른 글(또는 커서)을 감싼 그 종류 꾸밈만 벗긴다. 없으면 null.
export function clearColor(line: string, from: number, to: number, kind: MarkKind): Change | null {
	const mark = findMarkAround(line, from, to, kind);
	if (!mark) return null;
	const text = line.slice(mark.textFrom, mark.textTo);
	return { from: mark.from, to: mark.to, insert: text, selectFrom: mark.from, selectTo: mark.from + text.length };
}

// ───── 예전 표기 → 새 표기 ─────

function convertLegacyMarks(text: string): string {
	return text.replace(new RegExp(LEGACY_MARK_SRC, "g"), (_all, color: string, sep: string, inner: string) =>
		wrapMark(LEGACY_KIND[sep], resolveColor(color), convertLegacyMarks(inner)),
	);
}

// 줄 하나를 바꾼다. 인라인 코드 안은 그대로.
export function convertLegacyLine(line: string): string {
	let out = "";
	let last = 0;
	for (const [s, e] of findCodeSpans(line)) {
		out += convertLegacyMarks(line.slice(last, s)) + line.slice(s, e);
		last = e;
	}
	return out + convertLegacyMarks(line.slice(last));
}

// 노트 전체를 바꾼다. 앞머리(frontmatter)와 코드 블록은 그대로.
export function convertLegacyNote(note: string): string {
	const lines = note.split("\n");
	let fence: string | null = null;
	let inFrontmatter = lines[0] === "---";
	return lines
		.map((line, index) => {
			if (inFrontmatter) {
				if (index > 0 && (line === "---" || line === "...")) inFrontmatter = false;
				return line;
			}
			const fenceMark = /^\s*(`{3,}|~{3,})/.exec(line);
			if (fence) {
				if (fenceMark && fenceMark[1][0] === fence[0] && fenceMark[1].length >= fence.length) fence = null;
				return line;
			}
			if (fenceMark) {
				fence = fenceMark[1];
				return line;
			}
			return convertLegacyLine(line);
		})
		.join("\n");
}

// ───── 입력 도우미 ─────

// 방금 친 글자(pos 바로 앞 두 글자)가 꾸밈 기호인지. 세 번째 같은 글자(!!!)는 기호로 보지 않는다.
export function delimiterBefore(line: string, pos: number): { kind: MarkKind; from: number } | null {
	if (pos < 2) return null;
	const kind = KIND_OF_DELIMITER[line.slice(pos - 2, pos)];
	if (!kind) return null;
	if (pos >= 3 && line[pos - 3] === line[pos - 1]) return null;
	return { kind, from: pos - 2 };
}

// from 자리의 기호가 꾸밈을 열 수 있는지. 글자·숫자 바로 뒤에 붙은 기호(와!!, 단어==, snake__)는 보통 글이다.
export function canOpenAt(line: string, from: number): boolean {
	return from === 0 || !/[\p{L}\p{N}]/u.test(line[from - 1]);
}

// pos에서 끝나는 기호가 이미 열린 색 꾸밈을 닫는지.
export function closesMark(line: string, pos: number, kind: MarkKind): boolean {
	return findMarks(line).some((n) => !n.legacy && n.kind === kind && n.to === pos);
}
