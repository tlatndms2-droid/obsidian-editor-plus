// easy-markdown 플러그인과 같은 표기를 쓴다: 글자색 {{#hex:글}}, 하이라이트 {{#hex=글}}.
// 노트에는 실제 색 코드가 남아서, 색 목록을 고쳐도 이미 칠한 글은 그대로다.

export type ColorKind = "fg" | "hl";

const SEPARATOR: Record<ColorKind, string> = { fg: ":", hl: "=" };

// easy-markdown이 읽는 모양: 예전 이름 색 또는 #hex, 안의 글은 중괄호 없는 글 + 한 단계 중첩 {{…}}.
const COLOR_SRC = "(빨강|주황|노랑|초록|파랑|보라|회색|#[0-9a-fA-F]{3,8})";
const MARK_TEXT_SRC = "((?:[^{}\\n]|\\{\\{[^{}\\n]*\\}\\})+)";
const MARK_TEXT_RE = new RegExp(`^${MARK_TEXT_SRC}$`);

export interface Change {
	from: number;
	to: number;
	insert: string;
	// 바꾼 뒤 고른 글이 놓일 자리(줄 안 글자 위치)
	selectFrom: number;
	selectTo: number;
}

interface Mark {
	from: number;
	to: number;
	textFrom: number;
	text: string;
}

function markRegex(kind: ColorKind): RegExp {
	return new RegExp(`\\{\\{${COLOR_SRC}${SEPARATOR[kind]}${MARK_TEXT_SRC}\\}\\}`, "g");
}

// 줄 안에서 [from, to]를 감싸는 같은 종류의 색 표기를 찾는다.
export function findMark(line: string, from: number, to: number, kind: ColorKind): Mark | null {
	const re = markRegex(kind);
	let m: RegExpExecArray | null;
	while ((m = re.exec(line))) {
		const start = m.index;
		const end = start + m[0].length;
		if (start <= from && to <= end) {
			const textFrom = start + 2 + m[1].length + 1;
			return { from: start, to: end, textFrom, text: m[2] };
		}
	}
	return null;
}

// 고른 글에 색을 입힌다. 이미 같은 종류 색이 있으면 색만 바꾼다.
// 한 줄 안의 글이 아니면 null (easy-markdown이 읽을 수 없는 모양).
export function applyColor(line: string, from: number, to: number, kind: ColorKind, hex: string): Change | null {
	const mark = findMark(line, from, to, kind);
	if (mark) {
		const insert = `{{${hex}${SEPARATOR[kind]}${mark.text}}}`;
		const textFrom = mark.from + 2 + hex.length + 1;
		return { from: mark.from, to: mark.to, insert, selectFrom: textFrom, selectTo: textFrom + mark.text.length };
	}
	const text = line.slice(from, to);
	if (!MARK_TEXT_RE.test(text)) return null;
	const insert = `{{${hex}${SEPARATOR[kind]}${text}}}`;
	const textFrom = from + 2 + hex.length + 1;
	return { from, to, insert, selectFrom: textFrom, selectTo: textFrom + text.length };
}

// 고른 글(또는 커서)을 감싼 같은 종류 색 표기만 벗긴다. 없으면 null.
export function clearColor(line: string, from: number, to: number, kind: ColorKind): Change | null {
	const mark = findMark(line, from, to, kind);
	if (!mark) return null;
	return { from: mark.from, to: mark.to, insert: mark.text, selectFrom: mark.from, selectTo: mark.from + mark.text.length };
}
