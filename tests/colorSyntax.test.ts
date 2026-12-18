import { describe, expect, it } from "vitest";
import { applyColor, clearColor } from "../src/tools/colorSyntax";

const run = (line: string, c: { from: number; to: number; insert: string } | null) =>
	c ? line.slice(0, c.from) + c.insert + line.slice(c.to) : null;

describe("applyColor", () => {
	it("글자색은 {{#hex:글}}로 감싼다", () => {
		const line = "다음 주 마감일 확인";
		const c = applyColor(line, 5, 8, "fg", "#e03131");
		expect(run(line, c)).toBe("다음 주 {{#e03131:마감일}} 확인");
		expect(run(line, c)!.slice(c!.selectFrom, c!.selectTo)).toBe("마감일");
	});

	it("하이라이트는 {{#hex=글}}로 감싼다", () => {
		expect(run("가나다", applyColor("가나다", 0, 3, "hl", "#f5d33b"))).toBe("{{#f5d33b=가나다}}");
	});

	it("이미 칠한 글이면 색만 바꾼다", () => {
		const line = "a {{#e03131:마감일}} b";
		expect(run(line, applyColor(line, 12, 15, "fg", "#1c7ed6"))).toBe("a {{#1c7ed6:마감일}} b");
	});

	it("글자색 위에 하이라이트를 겹칠 수 있다", () => {
		const line = "{{#e03131:마감일}}";
		expect(run(line, applyColor(line, 0, line.length, "hl", "#f5d33b"))).toBe("{{#f5d33b={{#e03131:마감일}}}}");
	});

	it("중괄호가 섞인 글은 칠하지 않는다", () => {
		expect(applyColor("a{b", 0, 3, "fg", "#000000")).toBeNull();
	});
});

describe("clearColor", () => {
	it("커서가 안에 있으면 그 종류 색만 벗긴다", () => {
		const line = "x {{#f5d33b={{#e03131:마감일}}}} y";
		expect(run(line, clearColor(line, 25, 25, "hl"))).toBe("x {{#e03131:마감일}} y");
	});

	it("다른 종류 색은 건드리지 않는다", () => {
		expect(clearColor("{{#e03131:가}}", 11, 11, "hl")).toBeNull();
	});
});
