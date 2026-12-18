import { describe, expect, it } from "vitest";
import { readAlign, setAlign, stripAlign } from "../src/tools/alignText";

describe("readAlign", () => {
	it("표기가 없으면 왼쪽", () => {
		expect(readAlign("초대합니다")).toBe("left");
	});
	it("줄 끝 표기를 읽는다", () => {
		expect(readAlign("초대합니다 %%center%%")).toBe("center");
		expect(readAlign("끝 %%right%%  ")).toBe("right");
		expect(readAlign("양쪽 %%justify%%")).toBe("justify");
	});
	it("줄 가운데 있는 표기는 정렬이 아니다", () => {
		expect(readAlign("%%center%% 앞에 있음")).toBe("left");
	});
});

describe("setAlign", () => {
	it("붙이기: 줄 끝에 한 칸 띄우고 붙인다", () => {
		expect(setAlign("초대합니다", "center")).toBe("초대합니다 %%center%%");
	});
	it("바꾸기: 있던 표기를 바꾼다", () => {
		expect(setAlign("초대합니다 %%center%%", "right")).toBe("초대합니다 %%right%%");
	});
	it("빼기: 왼쪽은 표기를 뺀다", () => {
		expect(setAlign("초대합니다 %%center%%", "left")).toBe("초대합니다");
	});
	it("빈 줄에는 붙이지 않는다", () => {
		expect(setAlign("", "center")).toBe("");
		expect(setAlign("   ", "center")).toBe("   ");
	});
	it("제목 줄에도 붙는다", () => {
		expect(setAlign("# 제목", "center")).toBe("# 제목 %%center%%");
	});
});

describe("stripAlign", () => {
	it("표기와 앞 공백을 뺀다", () => {
		expect(stripAlign("글 %%justify%%")).toBe("글");
		expect(stripAlign("글")).toBe("글");
	});
});
