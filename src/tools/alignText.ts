// 문단 정렬 표기(줄 끝 %%center%%)를 읽고 쓰는 순수 함수. Obsidian·CM6 없이 테스트한다.

export type Align = "left" | "center" | "right" | "justify";

export const ALIGNS: Align[] = ["left", "center", "right", "justify"];

// 왼쪽은 기본값이라 표기를 남기지 않는다. 예전에 손으로 쓴 %%left%%도 읽어서 뺄 수 있게 한다.
const MARK_AT_END = /\s*%%(left|center|right|justify)%%\s*$/;

export function readAlign(line: string): Align {
	const match = MARK_AT_END.exec(line);
	return match ? (match[1] as Align) : "left";
}

export function stripAlign(line: string): string {
	return line.replace(MARK_AT_END, "");
}

// 붙이기·바꾸기·빼기를 한 함수로: 왼쪽이면 빼고, 아니면 표기를 하나만 남긴다.
export function setAlign(line: string, align: Align): string {
	if (line.trim() === "") return line;
	const body = stripAlign(line);
	return align === "left" ? body : `${body} %%${align}%%`;
}

// 줄 끝 표기가 차지하는 글자 범위(앞 공백 포함). 라이브 프리뷰에서 숨길 때 쓴다.
export function alignMarkRange(line: string): { from: number; to: number } | null {
	const match = MARK_AT_END.exec(line);
	return match ? { from: match.index, to: line.length } : null;
}
