// 고른 글 없이 툴바를 불러냈을 때, 커서가 놓인 단어를 찾는다. 순수 함수라 vitest로 시험한다.

// 고른 글을 지우고 그 자리에 넣거나 커서 자리에 넣는 도구.
// 단어를 골라 주면 그 단어가 지워지거나 넣는 자리가 바뀌므로 커서 그대로 실행한다.
const CURSOR_ONLY_COMMANDS = new Set([
	"editor-plus:easy-progress",
	"editor:insert-horizontal-rule",
	"editor:insert-footnote",
	"editor:attach-file",
]);

export function usesWord(commandId: string): boolean {
	return !CURSOR_ONLY_COMMANDS.has(commandId);
}

const WORD_CHAR = /[\p{L}\p{N}\p{M}_]/u;

// 커서(ch)에 닿은 단어의 자리. 글자·숫자가 이어진 만큼이고 한글도 같다. 단어 위가 아니면 null.
export function wordAt(line: string, ch: number): { from: number; to: number } | null {
	// 이모지처럼 두 칸짜리 글자의 가운데를 자르지 않게 글자 단위로 나눈다.
	let from = -1;
	let pos = 0;
	for (const char of line) {
		if (WORD_CHAR.test(char)) {
			if (from < 0) from = pos;
		} else {
			if (from >= 0 && from <= ch && ch <= pos) return trimWord(line, from, pos);
			from = -1;
		}
		pos += char.length;
	}
	return from >= 0 && from <= ch && ch <= pos ? trimWord(line, from, pos) : null;
}

function trimWord(line: string, from: number, to: number): { from: number; to: number } | null {
	// __밑줄__, _기울임_의 기호는 단어가 아니다.
	while (from < to && line[from] === "_") from++;
	while (to > from && line[to - 1] === "_") to--;
	// 꾸밈의 색 정보(#e03131:)를 감싸면 표기가 깨진다.
	const isColorCode = line[from - 1] === "#" && line[to] === ":";
	return from === to || isColorCode ? null : { from, to };
}
