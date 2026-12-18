// 목록 전환(• → 1. → ☐ → •)의 순수 함수.

export type ListKind = "plain" | "bullet" | "ordered" | "task";

export interface ListLine {
	indent: string;
	kind: ListKind;
	checked: boolean;
	rest: string;
}

const TASK = /^(\s*)[-*+] \[(.)\](?: (.*)|$)/;
const BULLET = /^(\s*)[-*+](?: (.*)|$)/;
const ORDERED = /^(\s*)(?:\d+|[a-z]{1,2}|[ivxlcdm]+|[A-Z]{1,2})[.)](?: (.*)|$)/;

export function parseListLine(line: string): ListLine {
	let m = TASK.exec(line);
	if (m) return { indent: m[1], kind: "task", checked: m[2] !== " ", rest: m[3] ?? "" };
	m = BULLET.exec(line);
	if (m) return { indent: m[1], kind: "bullet", checked: false, rest: m[2] ?? "" };
	m = ORDERED.exec(line);
	if (m) return { indent: m[1], kind: "ordered", checked: false, rest: m[2] ?? "" };
	const indent = /^\s*/.exec(line)![0];
	return { indent, kind: "plain", checked: false, rest: line.slice(indent.length) };
}

const NEXT: Record<ListKind, ListKind> = { plain: "bullet", bullet: "ordered", ordered: "task", task: "bullet" };

function indentWidth(indent: string): number {
	return indent.replace(/\t/g, "    ").length;
}

// 첫 줄 종류로 다음 종류를 정해 모든 줄을 같은 종류로 바꾼다. 번호는 깊이마다 1부터 센다.
export function cycleLines(lines: string[]): string[] {
	// 체크한 줄은 체크를 유지하려고 바꾸지 않는다. 다음 종류도 체크하지 않은 첫 줄로 정한다.
	const isChecked = (line: string): boolean => {
		const parsed = parseListLine(line);
		return parsed.kind === "task" && parsed.checked;
	};
	const first = lines.find((l) => l.trim() !== "" && !isChecked(l));
	if (first === undefined) return lines;
	const target = NEXT[parseListLine(first).kind];
	// 깊이(들여쓰기 폭)마다 번호를 센다. 얕은 줄이 나오면 더 깊은 번호는 다시 1부터.
	const counters = new Map<number, number>();
	return lines.map((line) => {
		if (line.trim() === "" || isChecked(line)) return line;
		const parsed = parseListLine(line);
		const width = indentWidth(parsed.indent);
		for (const w of [...counters.keys()]) if (w > width) counters.delete(w);
		const n = (counters.get(width) ?? 0) + 1;
		counters.set(width, n);
		const rest = parsed.rest === "" ? "" : ` ${parsed.rest}`;
		if (target === "bullet") return `${parsed.indent}-${rest}`;
		if (target === "ordered") return `${parsed.indent}${n}.${rest}`;
		return `${parsed.indent}- [ ]${rest}`;
	});
}

// 선택이 없을 때: 커서가 있는 목록 전체(하위 항목 포함). 목록이 아닌 줄이면 그 줄만.
export function findListBlock(lines: string[], lineIndex: number): { from: number; to: number } {
	const isListish = (i: number): boolean => {
		const line = lines[i];
		if (line === undefined || line.trim() === "") return false;
		return parseListLine(line).kind !== "plain";
	};
	if (!isListish(lineIndex)) return { from: lineIndex, to: lineIndex };
	let from = lineIndex;
	while (isListish(from - 1)) from--;
	let to = lineIndex;
	while (isListish(to + 1)) to++;
	return { from, to };
}
