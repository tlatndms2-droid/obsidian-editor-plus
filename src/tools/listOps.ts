// 목록 줄을 다루는 순수 함수들. 편집기 없이 줄 배열만 받아 바꿀 결과를 돌려준다(vitest로 시험).

import { formatMarker, markerValue, styleOfBlock } from "./numberStyleText";

export interface Pos {
	line: number;
	ch: number;
}

// 줄 [from, to) 을 newLines로 바꾸고 커서를 cursor에 둔다.
export interface LineEdit {
	from: number;
	to: number;
	newLines: string[];
	cursor: Pos;
}

export interface ListPrefix {
	indent: string;
	marker: string; // "-", "*", "+", "1." 같은 글머리
	checkbox: string | null; // "[ ]" 안의 글자
	end: number; // 글머리(와 체크박스, 띄어쓰기)가 끝나는 칸
}

// a. i. A. 목록도 목록 키가 먹게 글자 번호를 함께 알아본다(numberStyleText와 같은 모양).
const PREFIX_RE = /^(\s*)([-*+]|\d+[.)]|(?:[a-z]{1,2}|[ivxlcdm]+|[A-Z]{1,2})\.)(?:[ \t]+\[(.)\])?(?:[ \t]+|$)/;
const TAB_WIDTH = 4;

export function parsePrefix(line: string): ListPrefix | null {
	const m = PREFIX_RE.exec(line);
	if (!m) return null;
	return { indent: m[1], marker: m[2], checkbox: m[3] ?? null, end: m[0].length };
}

function indentWidth(line: string): number {
	let width = 0;
	for (const c of line) {
		if (c === " ") width += 1;
		else if (c === "\t") width += TAB_WIDTH;
		else break;
	}
	return width;
}

const isBlank = (line: string): boolean => line.trim() === "";

// 항목과 그 하위 줄 범위. 하위는 더 깊이 들여쓴 줄이 빈 줄 없이 이어지는 데까지다.
export interface ItemRange {
	start: number;
	end: number; // 마지막 하위 줄 다음 줄
	width: number;
}

function rangeFrom(lines: string[], start: number): ItemRange {
	const width = indentWidth(lines[start]);
	let end = start + 1;
	while (end < lines.length && !isBlank(lines[end]) && indentWidth(lines[end]) > width) end++;
	return { start, end, width };
}

// lineNo 줄이 들어 있는 가장 안쪽 항목. 목록 밖이면 null.
export function findItem(lines: string[], lineNo: number): ItemRange | null {
	if (lineNo < 0 || lineNo >= lines.length) return null;
	if (parsePrefix(lines[lineNo])) return rangeFrom(lines, lineNo);
	// 항목에 딸린 이어진 글줄이면 위로 올라가 그 항목을 찾는다.
	if (isBlank(lines[lineNo])) return null;
	const width = indentWidth(lines[lineNo]);
	for (let i = lineNo - 1; i >= 0; i--) {
		if (isBlank(lines[i])) return null;
		if (parsePrefix(lines[i]) && indentWidth(lines[i]) < width) return rangeFrom(lines, i);
		if (indentWidth(lines[i]) < width && !parsePrefix(lines[i])) return null;
	}
	return null;
}

function hasChildren(item: ItemRange): boolean {
	return item.end > item.start + 1;
}

// 같은 부모 아래 바로 위 형제 항목의 첫 줄.
function previousSibling(lines: string[], item: ItemRange): number | null {
	for (let i = item.start - 1; i >= 0; i--) {
		if (isBlank(lines[i])) return null;
		const w = indentWidth(lines[i]);
		if (w > item.width) continue;
		if (w === item.width && parsePrefix(lines[i])) return i;
		return null;
	}
	return null;
}

function nextSibling(lines: string[], item: ItemRange): number | null {
	const i = item.end;
	if (i >= lines.length || isBlank(lines[i])) return null;
	return indentWidth(lines[i]) === item.width && parsePrefix(lines[i]) ? i : null;
}

function parentOf(lines: string[], item: ItemRange): ItemRange | null {
	for (let i = item.start - 1; i >= 0; i--) {
		if (isBlank(lines[i])) return null;
		if (indentWidth(lines[i]) < item.width) return parsePrefix(lines[i]) ? rangeFrom(lines, i) : null;
	}
	return null;
}

// Tab: 하위 항목과 함께 한 단계 안으로. 위 형제가 없으면 들여쓸 수 없다.
export function indentItem(lines: string[], cursor: Pos, unit: string): LineEdit | null {
	const item = findItem(lines, cursor.line);
	if (!item || previousSibling(lines, item) === null) return null;
	const newLines = lines.slice(item.start, item.end).map((l) => unit + l);
	return { from: item.start, to: item.end, newLines, cursor: { line: cursor.line, ch: cursor.ch + unit.length } };
}

// Shift+Tab: 하위 항목과 함께 한 단계 밖으로. 뒤따르던 형제는 원래 부모에 남고,
// 이 항목은 부모 묶음 바로 뒤로 간다(outliner와 같게).
export function outdentItem(lines: string[], cursor: Pos): LineEdit | null {
	const item = findItem(lines, cursor.line);
	if (!item || item.width === 0) return null;
	const parent = parentOf(lines, item);
	const ownIndent = /^\s*/.exec(lines[item.start])![0];
	const parentIndent = parent ? /^\s*/.exec(lines[parent.start])![0] : "";
	const cut = ownIndent.length - parentIndent.length;
	if (cut <= 0) return null;
	const dedent = (l: string): string => l.slice(Math.min(cut, /^\s*/.exec(l)![0].length));

	const moved = lines.slice(item.start, item.end).map(dedent);
	const end = parent ? parent.end : item.end;
	const following = lines.slice(item.end, end);
	const newLine = item.start + following.length + (cursor.line - item.start);
	return {
		from: item.start,
		to: end,
		newLines: [...following, ...moved],
		cursor: { line: newLine, ch: Math.max(0, cursor.ch - cut) },
	};
}

const LETTER_MARKER = /^[a-zA-Z]+\.$/;

// 글자 목록(a. i. A.)은 번호를 대신 매겨 줄 곳이 없어서, 자리를 바꾼 두 항목의 번호 글자를 서로 바꿔 순서를 지킨다.
// 숫자 목록은 Obsidian이 다시 매긴다. 돌려주는 값은 [새 위쪽 줄, 새 아래쪽 줄]이다.
function swapLetterMarkers(newTop: string, newBottom: string): [string, string] {
	const top = parsePrefix(newTop);
	const bottom = parsePrefix(newBottom);
	if (!top || !bottom || !LETTER_MARKER.test(top.marker) || !LETTER_MARKER.test(bottom.marker)) return [newTop, newBottom];
	const replaceMarker = (line: string, p: ListPrefix, marker: string): string =>
		p.indent + marker + line.slice(p.indent.length + p.marker.length);
	return [replaceMarker(newTop, top, bottom.marker), replaceMarker(newBottom, bottom, top.marker)];
}

// Ctrl+Shift+↑/↓: 하위 항목과 함께 이웃 형제와 자리를 바꾼다.
export function moveItem(lines: string[], cursor: Pos, direction: "up" | "down"): LineEdit | null {
	const item = findItem(lines, cursor.line);
	if (!item) return null;
	const own = lines.slice(item.start, item.end);
	if (direction === "up") {
		const prev = previousSibling(lines, item);
		if (prev === null) return null;
		const above = lines.slice(prev, item.start);
		const [ownHead, aboveHead] = swapLetterMarkers(own[0], above[0]);
		return {
			from: prev,
			to: item.end,
			newLines: [ownHead, ...own.slice(1), aboveHead, ...above.slice(1)],
			cursor: { line: cursor.line - above.length, ch: cursor.ch },
		};
	}
	const next = nextSibling(lines, item);
	if (next === null) return null;
	const below = lines.slice(next, rangeFrom(lines, next).end);
	const [belowHead, ownHead] = swapLetterMarkers(below[0], own[0]);
	return {
		from: item.start,
		to: item.end + below.length,
		newLines: [belowHead, ...below.slice(1), ownHead, ...own.slice(1)],
		cursor: { line: cursor.line + below.length, ch: cursor.ch },
	};
}

// 같은 단계 다음 항목의 글머리: 번호는 하나 늘리고, 체크박스는 빈 칸으로.
function nextPrefix(p: ListPrefix): string {
	const num = /^(\d+)([.)])$/.exec(p.marker);
	const letter = /^([a-zA-Z]+)\.$/.exec(p.marker);
	let marker = p.marker;
	if (num) marker = `${Number(num[1]) + 1}${num[2]}`;
	else if (letter) {
		const style = styleOfBlock([letter[1]]);
		marker = `${formatMarker(markerValue(letter[1], style) + 1, style)}.`;
	}
	return `${p.indent}${marker} ${p.checkbox !== null ? "[ ] " : ""}`;
}

// 첫 하위 항목과 같은 모양의 글머리(번호는 그대로).
function samePrefix(p: ListPrefix): string {
	return `${p.indent}${p.marker} ${p.checkbox !== null ? "[ ] " : ""}`;
}

// Enter: 빈 항목은 내어쓰기, 하위가 있으면 하위 단계 첫 항목으로 새 줄,
// 접힌 항목이면 하위 묶음 뒤에 같은 단계 새 항목. 그 밖에는 null(Obsidian 기본 동작).
export function enterAction(lines: string[], cursor: Pos, folded: boolean): LineEdit | null {
	const line = lines[cursor.line];
	const prefix = parsePrefix(line);
	if (!prefix || cursor.ch < prefix.end) return null;
	const item = rangeFrom(lines, cursor.line);
	const before = line.slice(0, cursor.ch);
	const after = line.slice(cursor.ch);

	if (line.slice(prefix.end).trim() === "") {
		return prefix.indent === "" ? null : outdentItem(lines, { line: cursor.line, ch: prefix.end });
	}
	if (!hasChildren(item)) return null;

	if (folded) {
		const head = nextPrefix(prefix);
		const kept = lines.slice(item.start + 1, item.end);
		return {
			from: item.start,
			to: item.end,
			newLines: [before, ...kept, head + after],
			cursor: { line: item.end, ch: head.length },
		};
	}
	const childPrefix = parsePrefix(lines[item.start + 1]);
	const head = childPrefix ? samePrefix(childPrefix) : nextPrefix(prefix);
	return {
		from: cursor.line,
		to: cursor.line + 1,
		newLines: [before, head + after],
		cursor: { line: cursor.line + 1, ch: head.length },
	};
}

export interface Span {
	from: Pos;
	to: Pos;
}

// Ctrl+A 첫 번째: 지금 항목의 글(글머리 뒤부터 줄 끝까지).
export function itemContentSpan(lines: string[], lineNo: number): Span | null {
	const item = findItem(lines, lineNo);
	if (!item) return null;
	const prefix = parsePrefix(lines[item.start])!;
	return { from: { line: item.start, ch: prefix.end }, to: { line: item.start, ch: lines[item.start].length } };
}

// Ctrl+A 두 번째: 빈 줄로 나뉜 목록 덩어리 전체.
export function wholeListSpan(lines: string[], lineNo: number): Span | null {
	if (!findItem(lines, lineNo)) return null;
	let start = lineNo;
	while (start > 0 && !isBlank(lines[start - 1]) && (parsePrefix(lines[start - 1]) || indentWidth(lines[start - 1]) > 0)) start--;
	let end = lineNo;
	while (end + 1 < lines.length && !isBlank(lines[end + 1]) && (parsePrefix(lines[end + 1]) || indentWidth(lines[end + 1]) > 0)) end++;
	return { from: { line: start, ch: 0 }, to: { line: end, ch: lines[end].length } };
}

// 커서가 글머리 안(줄 처음 ~ 글머리 끝)에 들어가면 어디로 보낼지.
// 글머리 끝에서 왼쪽으로 오면 윗줄 끝으로, 그 밖에는 글머리 끝으로.
export function clampCursor(lines: string[], head: Pos, previous: Pos | null): Pos | null {
	const prefix = parsePrefix(lines[head.line]);
	if (!prefix || head.ch >= prefix.end) return null;
	const cameFromLeftEdge = previous !== null && previous.line === head.line && previous.ch === prefix.end;
	if (cameFromLeftEdge && head.line > 0) return { line: head.line - 1, ch: lines[head.line - 1].length };
	return { line: head.line, ch: prefix.end };
}
