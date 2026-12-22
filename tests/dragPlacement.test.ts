import { describe, expect, it } from "vitest";
import { Box, GAP, MenuPlacementInput, placeDragToolbar, PlacementInput, placeWithMenu } from "../src/toolbar/dragPlacement";

const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom });
const bounds = box(0, 100, 800, 600);

function input(over: Partial<PlacementInput>): PlacementInput {
	return { start: box(200, 300, 200, 320), end: box(300, 300, 300, 320), bounds, width: 120, height: 34, aboveReserve: 0, ...over };
}

describe("placeDragToolbar", () => {
	it("기본은 선택 아래, 선택 시작에 맞춘다", () => {
		expect(placeDragToolbar(input({}))).toEqual({ visible: true, left: 200, top: 320 + GAP, flipped: false });
	});

	it("아래 공간이 없으면 선택 위로 뒤집는다", () => {
		const p = placeDragToolbar(input({ start: box(200, 570, 200, 590), end: box(300, 570, 300, 590) }));
		expect(p).toEqual({ visible: true, left: 200, top: 570 - GAP - 34, flipped: true });
	});

	it("위로 뒤집을 때만 Claudian 칸 높이만큼 더 띄운다", () => {
		const below = placeDragToolbar(input({ aboveReserve: 40 }));
		expect(below).toMatchObject({ top: 320 + GAP, flipped: false });
		const above = placeDragToolbar(input({ start: box(200, 570, 200, 590), end: box(300, 570, 300, 590), aboveReserve: 40 }));
		expect(above).toMatchObject({ top: 570 - GAP - 34 - 40 - GAP, flipped: true });
	});

	it("선택이 화면 밖이면 숨긴다", () => {
		expect(placeDragToolbar(input({ start: box(200, 40, 200, 60), end: box(300, 40, 300, 60) }))).toEqual({ visible: false });
		expect(placeDragToolbar(input({ start: box(200, 700, 200, 720), end: box(300, 700, 300, 720) }))).toEqual({ visible: false });
	});

	it("오른쪽 끝을 넘지 않게 당긴다", () => {
		const p = placeDragToolbar(input({ start: box(760, 300, 760, 320), end: box(790, 300, 790, 320) }));
		expect(p).toMatchObject({ left: 800 - 120 });
	});
});

describe("placeWithMenu", () => {
	const window = box(0, 0, 800, 600);
	const place = (over: Partial<MenuPlacementInput>) =>
		placeWithMenu({ line: box(200, 290, 200, 310), menu: box(200, 300, 400, 550), bounds: window, width: 120, height: 34, aboveReserve: 0, ...over });

	it("누른 줄과 메뉴 위에 둔다", () => {
		expect(place({})).toEqual({ left: 200, top: 290 - GAP - 34 });
	});

	it("위에 자리가 없으면 메뉴 아래에 둔다", () => {
		expect(place({ line: box(200, 10, 200, 30), menu: box(200, 20, 400, 270) })).toEqual({ left: 200, top: 270 + GAP });
	});

	it("메뉴가 위로 펼쳐지면 누른 줄 아래에 둔다", () => {
		expect(place({ line: box(200, 500, 200, 520), menu: box(200, 260, 400, 510) })).toEqual({ left: 200, top: 520 + GAP });
	});

	it("위아래 모두 자리가 없으면 메뉴 옆에 둔다", () => {
		const line = box(200, 10, 200, 30);
		expect(place({ line, menu: box(200, 5, 400, 595) })).toEqual({ left: 400 + GAP, top: 5 });
		expect(place({ line, menu: box(600, 5, 790, 595) })).toEqual({ left: 600 - GAP - 120, top: 5 });
	});

	it("오른쪽 끝을 넘지 않고, Claudian 칸이 있으면 더 띄운다", () => {
		expect(place({ menu: box(750, 300, 800, 550) }).left).toBe(800 - 120);
		expect(place({ aboveReserve: 40 }).top).toBe(290 - GAP - 34 - 40 - GAP);
	});
});
