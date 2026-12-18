import { describe, expect, it } from "vitest";
import {
	continueItem,
	formatMarker,
	markerValue,
	parseLetterItem,
	restyleList,
	styleOfBlock,
} from "../src/tools/numberStyleText";

describe("formatMarker", () => {
	it("네 스타일로 번호를 만든다", () => {
		expect([1, 2, 3].map((n) => formatMarker(n, "decimal"))).toEqual(["1", "2", "3"]);
		expect([1, 2, 3].map((n) => formatMarker(n, "lower-alpha"))).toEqual(["a", "b", "c"]);
		expect([1, 2, 3, 4, 9].map((n) => formatMarker(n, "lower-roman"))).toEqual(["i", "ii", "iii", "iv", "ix"]);
		expect([1, 2, 3].map((n) => formatMarker(n, "upper-alpha"))).toEqual(["A", "B", "C"]);
	});
	it("z 다음은 aa", () => {
		expect(formatMarker(26, "lower-alpha")).toBe("z");
		expect(formatMarker(27, "lower-alpha")).toBe("aa");
	});
});

describe("markerValue", () => {
	it("글자를 번호로 읽는다", () => {
		expect(markerValue("c", "lower-alpha")).toBe(3);
		expect(markerValue("iv", "lower-roman")).toBe(4);
		expect(markerValue("B", "upper-alpha")).toBe(2);
		expect(markerValue("12", "decimal")).toBe(12);
	});
});

describe("parseLetterItem", () => {
	it("a. i. A. 줄을 읽는다", () => {
		expect(parseLetterItem("a. 사과")).toEqual({ indent: "", marker: "a", rest: "사과" });
		expect(parseLetterItem("  ii. 배")).toEqual({ indent: "  ", marker: "ii", rest: "배" });
		expect(parseLetterItem("A. 감")).toEqual({ indent: "", marker: "A", rest: "감" });
	});
	it("목록이 아닌 줄은 읽지 않는다", () => {
		expect(parseLetterItem("1. 사과")).toBeNull();
		expect(parseLetterItem("e.g. 예시")).toBeNull();
		expect(parseLetterItem("abc. 세 글자")).toBeNull();
		expect(parseLetterItem("사과")).toBeNull();
	});
	it("빈 항목도 읽는다", () => {
		expect(parseLetterItem("b. ")).toEqual({ indent: "", marker: "b", rest: "" });
	});
});

describe("styleOfBlock", () => {
	it("첫 항목이 i면 로마 숫자", () => {
		expect(styleOfBlock(["i", "ii"])).toBe("lower-roman");
	});
	it("a로 시작해 i까지 간 목록은 알파벳", () => {
		expect(styleOfBlock(["h", "i"])).toBe("lower-alpha");
	});
	it("대문자는 A. 스타일", () => {
		expect(styleOfBlock(["A"])).toBe("upper-alpha");
	});
});

describe("continueItem (Enter)", () => {
	it("다음 글자로 이어 쓴다", () => {
		expect(continueItem(["a. 사과"], 0)).toEqual({ kind: "next", text: "b. ", renumber: [] });
		expect(continueItem(["  A. 감"], 0)).toEqual({ kind: "next", text: "  B. ", renumber: [] });
	});
	it("로마 숫자 목록은 로마 숫자로 이어진다", () => {
		expect(continueItem(["i. 하나", "ii. 둘"], 1)).toEqual({ kind: "next", text: "iii. ", renumber: [] });
	});
	it("h. 다음은 i. (알파벳)", () => {
		expect(continueItem(["g. 일곱", "h. 여덟"], 1)).toEqual({ kind: "next", text: "i. ", renumber: [] });
	});
	it("중간에 넣으면 뒤 항목 번호가 하나씩 밀린다", () => {
		expect(continueItem(["a. 사과", "b. 배", "c. 감"], 0)).toEqual({
			kind: "next",
			text: "b. ",
			renumber: [
				{ line: 1, marker: "b", newMarker: "c" },
				{ line: 2, marker: "c", newMarker: "d" },
			],
		});
	});
	it("빈 항목에서 Enter면 목록을 끝낸다", () => {
		expect(continueItem(["a. 사과", "b. "], 1)).toEqual({ kind: "end", text: "" });
	});
	it("글자 목록이 아니면 맡지 않는다", () => {
		expect(continueItem(["1. 사과"], 0)).toBeNull();
		expect(continueItem(["사과"], 0)).toBeNull();
	});
});

describe("restyleList", () => {
	it("한 줄만 골라도 목록 전체가 바뀐다", () => {
		const lines = ["메모", "1. 사과", "2. 배", "3. 감", "", "끝"];
		expect(restyleList(lines, 2, "lower-alpha")).toEqual({
			from: 1,
			lines: ["a. 사과", "b. 배", "c. 감"],
		});
	});
	it("알파벳 목록을 숫자로 되돌린다", () => {
		expect(restyleList(["a. 사과", "b. 배"], 0, "decimal")?.lines).toEqual(["1. 사과", "2. 배"]);
	});
	it("하위 항목은 그대로 두고 같은 깊이만 바꾼다", () => {
		const lines = ["1. 사과", "    - 빨강", "2. 배"];
		expect(restyleList(lines, 0, "upper-alpha")?.lines).toEqual(["A. 사과", "    - 빨강", "B. 배"]);
	});
	it("시작 번호를 지킨다", () => {
		expect(restyleList(["c. 감", "d. 귤"], 0, "lower-roman")?.lines).toEqual(["iii. 감", "iv. 귤"]);
	});
	it("빈 항목의 빈칸을 지우지 않는다", () => {
		expect(restyleList(["a. 사과", "b. "], 0, "lower-roman")?.lines).toEqual(["i. 사과", "ii. "]);
	});
	it("번호 목록이 아닌 줄이면 null", () => {
		expect(restyleList(["- 사과"], 0, "lower-alpha")).toBeNull();
	});
});
