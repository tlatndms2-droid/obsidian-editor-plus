import { describe, expect, it } from "vitest";
import type { ToolItem } from "../src/settings/data";
import { commandIdsIn, insertAt, moveItem, removeAt, removeCommand } from "../src/toolbar/model";

const cmd = (id: string): ToolItem => ({ type: "command", commandId: id });
const ids = (list: ToolItem[]): string[] =>
	list.map((i) => (i.type === "command" ? i.commandId : i.type === "group" ? `[${ids(i.items).join(",")}]` : "|"));

function sample(): ToolItem[] {
	return [cmd("a"), cmd("b"), { type: "separator" }, { type: "group", icon: "x", name: "g", items: [cmd("c"), cmd("d")] }, cmd("e")];
}

describe("moveItem", () => {
	it("앞쪽 항목을 뒤로 옮긴다", () => {
		const list = sample();
		expect(moveItem(list, [0], { path: [4], position: "after" })).toBe(true);
		expect(ids(list)).toEqual(["b", "|", "[c,d]", "e", "a"]);
	});

	it("뒤쪽 항목을 앞으로 옮긴다", () => {
		const list = sample();
		moveItem(list, [4], { path: [0], position: "before" });
		expect(ids(list)).toEqual(["e", "a", "b", "|", "[c,d]"]);
	});

	it("묶음 위에 놓으면 묶음 끝으로 들어간다", () => {
		const list = sample();
		moveItem(list, [0], { path: [3], position: "inside" });
		expect(ids(list)).toEqual(["b", "|", "[c,d,a]", "e"]);
	});

	it("묶음 안 항목 사이에 놓을 수 있다", () => {
		const list = sample();
		moveItem(list, [1], { path: [3, 1], position: "before" });
		expect(ids(list)).toEqual(["a", "|", "[c,b,d]", "e"]);
	});

	it("묶음에서 끌어내면 낱개가 된다", () => {
		const list = sample();
		moveItem(list, [3, 0], { path: [0], position: "before" });
		expect(ids(list)).toEqual(["c", "a", "b", "|", "[d]", "e"]);
	});

	it("묶음 안에서 순서를 바꾼다", () => {
		const list = sample();
		moveItem(list, [3, 0], { path: [3, 1], position: "after" });
		expect(ids(list)).toEqual(["a", "b", "|", "[d,c]", "e"]);
	});

	it("묶음은 다른 묶음 안으로 들어가지 않는다", () => {
		const list: ToolItem[] = [...sample(), { type: "group", icon: "y", name: "h", items: [] }];
		expect(moveItem(list, [5], { path: [3], position: "inside" })).toBe(false);
		expect(moveItem(list, [5], { path: [3, 0], position: "before" })).toBe(false);
		expect(ids(list)).toEqual(["a", "b", "|", "[c,d]", "e", "[]"]);
	});

	it("일반 도구 안으로는 넣지 않는다", () => {
		const list = sample();
		expect(moveItem(list, [0], { path: [1], position: "inside" })).toBe(false);
		expect(ids(list)).toEqual(["a", "b", "|", "[c,d]", "e"]);
	});
});

describe("removeAt / insertAt", () => {
	it("지운 자리에 그대로 되돌린다", () => {
		const list = sample();
		const removed = removeAt(list, [3, 1])!;
		expect(ids(list)).toEqual(["a", "b", "|", "[c]", "e"]);
		insertAt(list, [3, 1], removed);
		expect(ids(list)).toEqual(["a", "b", "|", "[c,d]", "e"]);
	});
});

describe("commandIdsIn", () => {
	it("묶음 안 명령도 센다", () => {
		expect([...commandIdsIn(sample())].sort()).toEqual(["a", "b", "c", "d", "e"]);
	});
});

describe("removeCommand", () => {
	it("맨 위와 묶음 안의 같은 명령을 모두 뺀다", () => {
		const list = [...sample(), cmd("c")];
		expect(removeCommand(list, "c")).toBe(true);
		expect(ids(list)).toEqual(["a", "b", "|", "[d]", "e"]);
	});

	it("없는 명령이면 그대로 두고 false", () => {
		const list = sample();
		expect(removeCommand(list, "없음")).toBe(false);
		expect(ids(list)).toEqual(ids(sample()));
	});
});
