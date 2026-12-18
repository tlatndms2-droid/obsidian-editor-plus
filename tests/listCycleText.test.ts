import { describe, expect, it } from "vitest";
import { cycleLines, findListBlock, parseListLine } from "../src/tools/listCycleText";

describe("parseListLine", () => {
	it("종류를 읽는다", () => {
		expect(parseListLine("- 우유").kind).toBe("bullet");
		expect(parseListLine("1. 우유").kind).toBe("ordered");
		expect(parseListLine("a. 우유").kind).toBe("ordered");
		expect(parseListLine("- [ ] 우유").kind).toBe("task");
		expect(parseListLine("- [x] 우유")).toMatchObject({ kind: "task", checked: true, rest: "우유" });
		expect(parseListLine("우유").kind).toBe("plain");
	});
});

describe("cycleLines: • → 1. → ☐ → •", () => {
	it("• → 1.", () => {
		expect(cycleLines(["- 우유", "- 달걀"])).toEqual(["1. 우유", "2. 달걀"]);
	});
	it("1. → ☐", () => {
		expect(cycleLines(["1. 우유", "2. 달걀"])).toEqual(["- [ ] 우유", "- [ ] 달걀"]);
	});
	it("☐ → •", () => {
		expect(cycleLines(["- [ ] 우유", "- [ ] 달걀"])).toEqual(["- 우유", "- 달걀"]);
	});
	it("목록 아닌 줄은 • 로", () => {
		expect(cycleLines(["우유"])).toEqual(["- 우유"]);
	});
	it("체크한 줄은 체크를 유지한다", () => {
		expect(cycleLines(["1. 우유", "- [x] 달걀"])).toEqual(["- [ ] 우유", "- [x] 달걀"]);
		expect(cycleLines(["- [ ] 우유", "- [x] 달걀"])).toEqual(["- 우유", "- [x] 달걀"]);
		expect(cycleLines(["- 우유", "- [x] 달걀"])).toEqual(["1. 우유", "- [x] 달걀"]);
	});
	it("체크한 줄이 맨 앞이면 다음 줄로 종류를 정한다", () => {
		expect(cycleLines(["- [x] 우유", "- 달걀"])).toEqual(["- [x] 우유", "1. 달걀"]);
	});
	it("들여쓰기를 지키고 깊이마다 번호를 따로 센다", () => {
		expect(cycleLines(["- 과일", "    - 사과", "    - 배", "- 채소"])).toEqual([
			"1. 과일",
			"    1. 사과",
			"    2. 배",
			"2. 채소",
		]);
	});
	it("빈 줄은 건드리지 않는다", () => {
		expect(cycleLines(["- 우유", "", "- 달걀"])).toEqual(["1. 우유", "", "2. 달걀"]);
	});
});

describe("findListBlock", () => {
	it("커서가 있는 목록 전체를 찾는다", () => {
		const lines = ["제목", "- 우유", "    - 저지방", "- 달걀", "", "끝"];
		expect(findListBlock(lines, 3)).toEqual({ from: 1, to: 3 });
	});
	it("목록이 아닌 줄이면 그 줄만", () => {
		expect(findListBlock(["제목", "- 우유"], 0)).toEqual({ from: 0, to: 0 });
	});
});
