import { describe, expect, it } from "vitest";
import { usesWord, wordAt } from "../src/toolbar/wordTarget";

function pick(line: string, ch: number): string | null {
	const word = wordAt(line, ch);
	return word && line.slice(word.from, word.to);
}

describe("wordAt", () => {
	it("커서가 단어 가운데·앞·뒤에 있으면 그 단어", () => {
		expect(pick("one two three", 5)).toBe("two");
		expect(pick("one two three", 4)).toBe("two");
		expect(pick("one two three", 7)).toBe("two");
		expect(pick("one two", 7)).toBe("two");
	});

	it("한글 단어도 찾는다", () => {
		expect(pick("가나다 하이라이트를 여기에", 6)).toBe("하이라이트를");
		expect(pick("오늘(일정)", 4)).toBe("일정");
	});

	it("단어에 닿지 않으면 null", () => {
		expect(pick("", 0)).toBeNull();
		expect(pick("가  나", 2)).toBeNull();
		expect(pick("끝. ", 3)).toBeNull();
	});

	it("두 칸짜리 글자 옆에서도 자리가 어긋나지 않는다", () => {
		expect(pick("😀단어 뒤", 3)).toBe("단어");
	});

	it("꾸밈 기호와 색 정보는 단어로 보지 않는다", () => {
		expect(pick("__#1c7ed6:밑줄__", 11)).toBe("밑줄");
		expect(pick("==#f5d33b:글==", 5)).toBeNull();
		expect(pick("____", 2)).toBeNull();
	});
});

describe("usesWord", () => {
	it("고른 글을 지우고 넣는 도구에는 단어를 골라 주지 않는다", () => {
		expect(usesWord("editor-plus:easy-progress")).toBe(false);
		expect(usesWord("editor:toggle-bold")).toBe(true);
	});
});
