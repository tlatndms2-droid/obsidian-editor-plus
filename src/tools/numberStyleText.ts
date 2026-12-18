// a. i. A. 번호 목록을 읽고 바꾸는 순수 함수. 노트에는 친 글자 그대로 두고, 보기에서만 목록처럼 그린다.

export type NumberStyle = "decimal" | "lower-alpha" | "lower-roman" | "upper-alpha";

export const NUMBER_STYLES: { style: NumberStyle; label: string }[] = [
	{ style: "decimal", label: "1. 2. 3." },
	{ style: "lower-alpha", label: "a. b. c." },
	{ style: "lower-roman", label: "i. ii. iii." },
	{ style: "upper-alpha", label: "A. B. C." },
];

export interface LetterItem {
	indent: string;
	marker: string;
	rest: string;
}

// 글자 번호는 두 글자까지(z 다음 aa), 로마 숫자는 더 길 수 있다. "e.g."처럼 점 뒤에 빈칸이 없으면 목록이 아니다.
const LETTER_ITEM = /^(\s*)([a-z]{1,2}|[ivxlcdm]+|[A-Z]{1,2})\.(?: (.*)|$)/;
const ORDERED_ITEM = /^(\s*)(\d+|[a-z]{1,2}|[ivxlcdm]+|[A-Z]{1,2})\.(?: (.*)|$)/;
const ROMAN = /^[ivxlcdm]+$/;

const ROMAN_TABLE: [number, string][] = [
	[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
	[50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
];

function toRoman(n: number): string {
	let out = "";
	for (const [value, text] of ROMAN_TABLE) {
		while (n >= value) {
			out += text;
			n -= value;
		}
	}
	return out;
}

function fromRoman(text: string): number {
	let total = 0;
	let rest = text;
	for (const [value, part] of ROMAN_TABLE) {
		while (rest.startsWith(part)) {
			total += value;
			rest = rest.slice(part.length);
		}
	}
	return total;
}

function toLetters(n: number): string {
	let out = "";
	while (n > 0) {
		n -= 1;
		out = String.fromCharCode(97 + (n % 26)) + out;
		n = Math.floor(n / 26);
	}
	return out;
}

function fromLetters(text: string): number {
	let n = 0;
	for (const ch of text.toLowerCase()) n = n * 26 + (ch.charCodeAt(0) - 96);
	return n;
}

export function formatMarker(n: number, style: NumberStyle): string {
	if (style === "decimal") return String(n);
	if (style === "lower-roman") return toRoman(n);
	const letters = toLetters(n);
	return style === "upper-alpha" ? letters.toUpperCase() : letters;
}

export function markerValue(marker: string, style: NumberStyle): number {
	if (style === "decimal") return parseInt(marker, 10);
	if (style === "lower-roman") return fromRoman(marker);
	return fromLetters(marker);
}

export function parseLetterItem(line: string): LetterItem | null {
	const match = LETTER_ITEM.exec(line);
	return match ? { indent: match[1], marker: match[2], rest: match[3] ?? "" } : null;
}

function parseOrderedItem(line: string): LetterItem | null {
	const match = ORDERED_ITEM.exec(line);
	return match ? { indent: match[1], marker: match[2], rest: match[3] ?? "" } : null;
}

// i와 h 다음 i처럼 글자만으로는 알 수 없어서 목록 첫 항목으로 정한다: 첫 항목이 i(또는 ii…)면 로마 숫자.
export function styleOfBlock(markers: string[]): NumberStyle {
	const first = markers[0] ?? "";
	if (/^\d+$/.test(first)) return "decimal";
	if (/^[A-Z]+$/.test(first)) return "upper-alpha";
	if (ROMAN.test(first) && (first === "i" || first.length > 1)) return "lower-roman";
	return "lower-alpha";
}

function indentWidth(text: string): number {
	return text.replace(/\t/g, "    ").length;
}

// lineIndex 줄이 속한 번호 목록에서 같은 깊이 항목들의 줄 번호. 더 깊이 들여 쓴 줄(하위 항목)은 건너뛴다.
function sameLevelItems(lines: string[], lineIndex: number): number[] | null {
	const own = parseOrderedItem(lines[lineIndex] ?? "");
	if (!own) return null;
	const width = indentWidth(own.indent);
	const belongs = (i: number): "item" | "child" | "stop" => {
		const line = lines[i];
		if (line === undefined || line.trim() === "") return "stop";
		const item = parseOrderedItem(line);
		const w = indentWidth(/^\s*/.exec(line)![0]);
		if (item && w === width) return "item";
		return w > width ? "child" : "stop";
	};
	let start = lineIndex;
	for (let i = lineIndex - 1; i >= 0; i--) {
		const kind = belongs(i);
		if (kind === "stop") break;
		if (kind === "item") start = i;
	}
	const items: number[] = [];
	for (let i = start; i < lines.length; i++) {
		const kind = belongs(i);
		if (kind === "stop") break;
		if (kind === "item") items.push(i);
	}
	return items;
}

// renumber: 새 항목이 끼어들어 번호가 하나씩 밀리는 뒤 항목들(줄 번호, 옛 번호, 새 번호)
export interface Renumber {
	line: number;
	marker: string;
	newMarker: string;
}

export type EnterResult = { kind: "next"; text: string; renumber: Renumber[] } | { kind: "end"; text: string };

// a. i. A. 항목에서 Enter: 내용이 있으면 다음 번호, 빈 항목이면 번호를 지워 목록을 끝낸다.
// 숫자 목록은 Obsidian이 이미 이어 주므로 맡지 않는다(null).
export function continueItem(lines: string[], lineIndex: number): EnterResult | null {
	const item = parseLetterItem(lines[lineIndex] ?? "");
	if (!item) return null;
	if (item.rest.trim() === "") return { kind: "end", text: item.indent };
	const block = sameLevelItems(lines, lineIndex) ?? [lineIndex];
	const style = styleOfBlock(block.map((i) => parseOrderedItem(lines[i])!.marker));
	const value = markerValue(item.marker, style);
	const next = formatMarker(value + 1, style);
	const renumber = block
		.filter((i) => i > lineIndex)
		.map((line, k) => ({ line, marker: parseOrderedItem(lines[line])!.marker, newMarker: formatMarker(value + 2 + k, style) }))
		.filter((r) => r.marker !== r.newMarker);
	return { kind: "next", text: `${item.indent}${next}. `, renumber };
}

// 한 줄만 골라도 그 목록 전체(같은 깊이 항목)의 번호를 새 스타일로 다시 매긴다.
// 바뀐 범위의 첫 줄 번호와 그 범위의 새 줄들을 돌려준다.
export function restyleList(lines: string[], lineIndex: number, style: NumberStyle): { from: number; lines: string[] } | null {
	const items = sameLevelItems(lines, lineIndex);
	if (!items || items.length === 0) return null;
	const from = items[0];
	const to = items[items.length - 1];
	const out = lines.slice(from, to + 1);
	// 목록이 c.부터 시작하면 바꾼 뒤에도 셋째(iii., 3.)부터 시작한다.
	const markers = items.map((i) => parseOrderedItem(lines[i])!.marker);
	const start = markerValue(markers[0], styleOfBlock(markers));
	items.forEach((lineNo, n) => {
		const item = parseOrderedItem(lines[lineNo])!;
		// 번호 글자만 바꾸고 점 뒤(빈 항목의 빈칸 포함)는 그대로 둔다.
		const afterMarker = lines[lineNo].slice(item.indent.length + item.marker.length);
		out[lineNo - from] = `${item.indent}${formatMarker(start + n, style)}${afterMarker}`;
	});
	return { from, lines: out };
}

// 읽기 모드에서 <ol type>에 넣을 값
export function htmlListType(style: NumberStyle): string {
	return { decimal: "1", "lower-alpha": "a", "lower-roman": "i", "upper-alpha": "A" }[style];
}
