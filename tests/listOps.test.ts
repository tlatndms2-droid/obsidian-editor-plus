import { describe, expect, it } from "vitest";
import {
	clampCursor,
	enterAction,
	findItem,
	indentItem,
	itemContentSpan,
	LineEdit,
	moveItem,
	outdentItem,
	wholeListSpan,
} from "../src/tools/listOps";

function apply(lines: string[], edit: LineEdit | null): string[] {
	if (!edit) throw new Error("edit is null");
	return [...lines.slice(0, edit.from), ...edit.newLines, ...lines.slice(edit.to)];
}

// UI 문서 12쪽 예시
const fruit = ["- 과일", "- 사과", "\t- 빨간 것으로", "- 채소"];

describe("findItem", () => {
	it("하위 줄까지 범위로 잡는다", () => {
		expect(findItem(fruit, 1)).toEqual({ start: 1, end: 3, width: 0 });
	});
	it("이어진 글줄이면 그 항목을 찾는다", () => {
		expect(findItem(["- a", "  계속", "- b"], 1)?.start).toBe(0);
	});
	it("목록 밖이면 null", () => {
		expect(findItem(["그냥 글", "- a"], 0)).toBeNull();
	});
});

describe("indentItem (Tab)", () => {
	it("하위 항목과 함께 한 단계 안으로", () => {
		const edit = indentItem(fruit, { line: 1, ch: 2 }, "\t");
		expect(apply(fruit, edit)).toEqual(["- 과일", "\t- 사과", "\t\t- 빨간 것으로", "- 채소"]);
		expect(edit!.cursor).toEqual({ line: 1, ch: 3 });
	});
	it("위 형제가 없으면 하지 않는다", () => {
		expect(indentItem(fruit, { line: 0, ch: 2 }, "\t")).toBeNull();
		expect(indentItem(fruit, { line: 2, ch: 3 }, "\t")).toBeNull();
	});
});

describe("outdentItem (Shift+Tab)", () => {
	it("하위 항목과 함께 한 단계 밖으로", () => {
		const lines = ["- 과일", "\t- 사과", "\t\t- 빨간 것으로", "- 채소"];
		const edit = outdentItem(lines, { line: 1, ch: 3 });
		expect(apply(lines, edit)).toEqual(fruit);
		expect(edit!.cursor).toEqual({ line: 1, ch: 2 });
	});
	it("뒤 형제는 부모에 남고 항목은 부모 묶음 뒤로 간다", () => {
		const lines = ["- p", "\t- a", "\t\t- a1", "\t- b", "- q"];
		const edit = outdentItem(lines, { line: 1, ch: 3 });
		expect(apply(lines, edit)).toEqual(["- p", "\t- b", "- a", "\t- a1", "- q"]);
		expect(edit!.cursor).toEqual({ line: 2, ch: 2 });
	});
	it("맨 바깥이면 하지 않는다", () => {
		expect(outdentItem(fruit, { line: 1, ch: 2 })).toBeNull();
	});
	it("띄어쓰기 들여쓰기도 된다", () => {
		const lines = ["- p", "    - a", "        - a1"];
		expect(apply(lines, outdentItem(lines, { line: 1, ch: 6 }))).toEqual(["- p", "- a", "    - a1"]);
	});
});

describe("moveItem (Ctrl+Shift+↑↓)", () => {
	it("아래 형제와 하위 항목째 자리를 바꾼다", () => {
		const edit = moveItem(fruit, { line: 1, ch: 4 }, "down");
		expect(apply(fruit, edit)).toEqual(["- 과일", "- 채소", "- 사과", "\t- 빨간 것으로"]);
		expect(edit!.cursor).toEqual({ line: 2, ch: 4 });
	});
	it("위 형제와 하위 항목째 자리를 바꾼다", () => {
		const edit = moveItem(fruit, { line: 1, ch: 4 }, "up");
		expect(apply(fruit, edit)).toEqual(["- 사과", "\t- 빨간 것으로", "- 과일", "- 채소"]);
		expect(edit!.cursor).toEqual({ line: 0, ch: 4 });
	});
	it("하위 줄에서 옮기면 그 하위 항목만 옮기고, 형제가 없으면 하지 않는다", () => {
		expect(moveItem(fruit, { line: 2, ch: 3 }, "up")).toBeNull();
		expect(moveItem(fruit, { line: 3, ch: 3 }, "down")).toBeNull();
	});
	it("부모 경계를 넘지 않는다", () => {
		const lines = ["- p", "\t- a", "- q", "\t- b"];
		expect(moveItem(lines, { line: 3, ch: 3 }, "up")).toBeNull();
	});
});

describe("enterAction (Enter)", () => {
	it("빈 하위 항목은 내어쓰기", () => {
		const lines = ["- a", "\t- "];
		const edit = enterAction(lines, { line: 1, ch: 3 }, false);
		expect(apply(lines, edit)).toEqual(["- a", "- "]);
		expect(edit!.cursor).toEqual({ line: 1, ch: 2 });
	});
	it("맨 바깥 빈 항목은 기본 동작에 맡긴다", () => {
		expect(enterAction(["- a", "- "], { line: 1, ch: 2 }, false)).toBeNull();
	});
	it("하위가 있으면 하위 단계 첫 항목으로 새 줄", () => {
		const edit = enterAction(fruit, { line: 1, ch: 4 }, false);
		expect(apply(fruit, edit)).toEqual(["- 과일", "- 사과", "\t- ", "\t- 빨간 것으로", "- 채소"]);
		expect(edit!.cursor).toEqual({ line: 2, ch: 3 });
	});
	it("가운데서 누르면 뒷글자가 새 하위 항목으로 간다", () => {
		const lines = ["- 사과즙", "\t1. 빨간"];
		expect(apply(lines, enterAction(lines, { line: 0, ch: 4 }, false))).toEqual(["- 사과", "\t1. 즙", "\t1. 빨간"]);
	});
	it("접힌 항목이면 하위 묶음 뒤에 같은 단계 새 항목", () => {
		const lines = ["1. 사과", "\t- 빨간", "2. 채소"];
		const edit = enterAction(lines, { line: 0, ch: 5 }, true);
		expect(apply(lines, edit)).toEqual(["1. 사과", "\t- 빨간", "2. ", "2. 채소"]);
		expect(edit!.cursor).toEqual({ line: 2, ch: 3 });
	});
	it("체크박스는 빈 칸으로 이어진다", () => {
		const lines = ["- [x] 끝", "\t- [ ] 하위"];
		expect(apply(lines, enterAction(lines, { line: 0, ch: 7 }, true))).toEqual(["- [x] 끝", "\t- [ ] 하위", "- [ ] "]);
	});
	it("하위가 없으면 기본 동작에 맡긴다", () => {
		expect(enterAction(fruit, { line: 3, ch: 4 }, false)).toBeNull();
	});
});

describe("Ctrl+A 두 단계", () => {
	const lines = ["글", "", "- a", "\t- 사과", "- b", "", "끝"];
	it("첫 번째는 지금 항목 글", () => {
		expect(itemContentSpan(lines, 3)).toEqual({ from: { line: 3, ch: 3 }, to: { line: 3, ch: 5 } });
	});
	it("두 번째는 목록 전체", () => {
		expect(wholeListSpan(lines, 3)).toEqual({ from: { line: 2, ch: 0 }, to: { line: 4, ch: 3 } });
	});
	it("목록 밖이면 null", () => {
		expect(itemContentSpan(lines, 0)).toBeNull();
		expect(wholeListSpan(lines, 6)).toBeNull();
	});
});

describe("clampCursor (커서가 글머리 앞으로 가지 않게)", () => {
	const lines = ["- a", "\t- [ ] 할 일"];
	it("글머리 안이면 글머리 끝으로", () => {
		expect(clampCursor(lines, { line: 1, ch: 0 }, null)).toEqual({ line: 1, ch: 7 });
		expect(clampCursor(lines, { line: 1, ch: 3 }, { line: 0, ch: 1 })).toEqual({ line: 1, ch: 7 });
	});
	it("글머리 끝에서 왼쪽으로 가면 윗줄 끝으로", () => {
		expect(clampCursor(lines, { line: 1, ch: 6 }, { line: 1, ch: 7 })).toEqual({ line: 0, ch: 3 });
	});
	it("글 안이면 그대로", () => {
		expect(clampCursor(lines, { line: 1, ch: 8 }, null)).toBeNull();
	});
});

describe("a. i. A. 목록", () => {
	const letters = ["a. 가", "b. 나", "\tc. 다", "d. 라"];
	it("글머리로 알아본다", () => {
		expect(itemContentSpan(letters, 1)).toEqual({ from: { line: 1, ch: 3 }, to: { line: 1, ch: 4 } });
		expect(findItem(["e.g. 예시"], 0)).toBeNull();
	});
	it("Ctrl+Shift+↑로 하위와 함께 옮긴다", () => {
		expect(apply(letters, moveItem(letters, { line: 1, ch: 3 }, "up"))).toEqual(["a. 나", "\tc. 다", "b. 가", "d. 라"]);
	});
	it("Ctrl+Shift+↓로 옮겨도 번호 순서를 지킨다", () => {
		expect(apply(letters, moveItem(letters, { line: 0, ch: 3 }, "down"))).toEqual(["a. 나", "\tc. 다", "b. 가", "d. 라"]);
		const roman = ["i. 하나", "ii. 둘", "iii. 셋"];
		expect(apply(roman, moveItem(roman, { line: 2, ch: 5 }, "up"))).toEqual(["i. 하나", "ii. 셋", "iii. 둘"]);
	});
	it("Home은 글머리 뒤로 보낸다", () => {
		expect(clampCursor(["i. 하나"], { line: 0, ch: 0 }, null)).toEqual({ line: 0, ch: 3 });
	});
	it("접힌 항목에서 Enter는 다음 글자 번호", () => {
		const edit = enterAction(["A. 가", "\tB. 나"], { line: 0, ch: 4 }, true);
		expect(edit!.newLines[2]).toBe("B. ");
	});
});
