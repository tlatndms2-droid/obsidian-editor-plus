import { describe, expect, it } from "vitest";
import {
	applyColor,
	clearColor,
	closesMark,
	convertLegacyNote,
	delimiterBefore,
	canOpenAt,
	fieldRange,
	findMarks,
	MarkNode,
	parseLine,
	WordNode,
} from "../src/easy/syntax";

const run = (line: string, c: { from: number; to: number; insert: string } | null) =>
	c ? line.slice(0, c.from) + c.insert + line.slice(c.to) : null;

const slice = (line: string, n: MarkNode) => ({
	text: line.slice(n.textFrom, n.textTo),
	color: line.slice(n.colorFrom, n.colorTo),
});

describe("parseLine: 새 표기", () => {
	it("글자색·하이라이트·밑줄을 읽는다", () => {
		const line = "a !!#e5534b:빨강!! b ==#f5d33b:노랑== c __#3b82d6:파랑__";
		const marks = findMarks(line);
		expect(marks.map((m) => [m.kind, m.color])).toEqual([
			["fg", "#e5534b"],
			["hl", "#f5d33b"],
			["ul", "#3b82d6"],
		]);
		expect(slice(line, marks[0])).toEqual({ text: "빨강", color: "#e5534b:" });
	});

	it("중첩을 읽는다 (바깥 것이 먼저)", () => {
		const line = "!!#e5534b:==#f5d33b:글==!!";
		const [outer, inner] = findMarks(line);
		expect(outer.kind).toBe("fg");
		expect(outer.from).toBe(0);
		expect(outer.to).toBe(line.length);
		expect(slice(line, outer).text).toBe("==#f5d33b:글==");
		expect(inner.kind).toBe("hl");
		expect(slice(line, inner)).toEqual({ text: "글", color: "#f5d33b:" });
	});

	it("색 정보가 없으면 꾸밈이 아니다", () => {
		expect(findMarks("정말!! 대박!!")).toEqual([]);
		expect(findMarks("==기본 하이라이트==")).toEqual([]);
		expect(findMarks("__굵게__")).toEqual([]);
	});

	it("색 꾸밈 안의 색 없는 하이라이트는 건너뛴다", () => {
		const line = "!!#e5534b:==글==!!";
		const marks = findMarks(line);
		expect(marks).toHaveLength(1);
		expect(slice(line, marks[0]).text).toBe("==글==");
	});

	it("빈 꾸밈도 읽는다 (단축키로 막 넣은 것)", () => {
		const [m] = findMarks("!!#e5534b:!!");
		expect(m.textFrom).toBe(m.textTo);
	});

	it("인라인 코드 안은 읽지 않는다", () => {
		expect(findMarks("`!!#e5534b:글!!`")).toEqual([]);
	});

	it("윗주·툴팁·진행 막대를 읽는다", () => {
		const nodes = parseLine("{단어|뜻} {#e5534b:단어|뜻} {말?설명} {70%} {150%}");
		expect(nodes.map((n) => n.type)).toEqual(["ruby", "ruby", "tooltip", "progress", "progress"]);
		const colored = nodes[1] as WordNode;
		expect(colored.color).toBe("#e5534b");
		expect([colored.word, colored.note]).toEqual(["단어", "뜻"]);
		expect(nodes[4]).toMatchObject({ value: 100 });
	});

	it("윗주 안의 기호는 꾸밈으로 읽지 않는다", () => {
		expect(findMarks("{정말!!|뜻!!}")).toEqual([]);
	});

	it("꾸밈 안에 윗주가 들어갈 수 있다", () => {
		const nodes = parseLine("!!#e5534b:{단어|뜻}!!");
		expect(nodes.map((n) => n.type)).toEqual(["mark", "ruby"]);
	});
});

describe("parseLine: 예전 표기", () => {
	it("네 가지 색 효과와 색 이름을 읽는다", () => {
		const marks = findMarks("{{#e03131:가}} {{#f5d33b=나}} {{빨강~다}} {{#3b82d6_라}}");
		expect(marks.map((m) => [m.kind, m.half, m.color, m.legacy])).toEqual([
			["fg", false, "#e03131", true],
			["hl", false, "#f5d33b", true],
			["hl", true, "#e5534b", true],
			["ul", false, "#3b82d6", true],
		]);
	});

	it("한 단계 중첩을 읽는다", () => {
		const line = "{{#f5d33b={{#e03131:마감일}}}}";
		const marks = findMarks(line);
		expect(marks.map((m) => m.kind)).toEqual(["hl", "fg"]);
		expect(slice(line, marks[1]).text).toBe("마감일");
	});
});

describe("applyColor / clearColor", () => {
	it("고른 글을 새 표기로 감싼다", () => {
		const line = "다음 주 마감일 확인";
		const c = applyColor(line, 5, 8, "fg", "#e03131");
		expect(run(line, c)).toBe("다음 주 !!#e03131:마감일!! 확인");
		expect(run(line, c)!.slice(c!.selectFrom, c!.selectTo)).toBe("마감일");
	});

	it("하이라이트·밑줄 표기", () => {
		expect(run("가", applyColor("가", 0, 1, "hl", "#f5d33b"))).toBe("==#f5d33b:가==");
		expect(run("가", applyColor("가", 0, 1, "ul", "#3b82d6"))).toBe("__#3b82d6:가__");
	});

	it("이미 그 종류 꾸밈 안이면 색만 바꾼다", () => {
		const line = "a !!#e03131:마감일!! b";
		const c = applyColor(line, 12, 15, "fg", "#1c7ed6");
		expect(run(line, c)).toBe("a !!#1c7ed6:마감일!! b");
		expect(run(line, c)!.slice(c!.selectFrom, c!.selectTo)).toBe("마감일");
	});

	it("예전 표기 안이면 새 표기로 바꿔 쓴다", () => {
		const line = "{{#e03131:가}}";
		expect(run(line, applyColor(line, 10, 11, "fg", "#1c7ed6"))).toBe("!!#1c7ed6:가!!");
	});

	it("글자색 위에 하이라이트를 겹친다", () => {
		const line = "!!#e03131:가!!";
		expect(run(line, applyColor(line, 0, line.length, "hl", "#f5d33b"))).toBe("==#f5d33b:!!#e03131:가!!==");
	});

	it("다른 꾸밈의 기호를 반만 걸치면 감싸지 않는다", () => {
		const line = "!!#1c7ed6:마감일!! 확인";
		expect(applyColor(line, 13, 15, "ul", "#000000")).toBeNull();
		expect(run(line, applyColor(line, 12, 13, "ul", "#000000"))).toBe("!!#1c7ed6:마감__#000000:일__!! 확인");
		expect(applyColor("{단어|뜻} 끝", 2, 7, "fg", "#000000")).toBeNull();
	});

	it("같은 기호가 든 글은 감싸지 않는다", () => {
		expect(applyColor("정말!!", 0, 4, "fg", "#000000")).toBeNull();
	});

	it("그 종류 꾸밈만 벗긴다", () => {
		const line = "x ==#f5d33b:!!#e03131:가!!== y";
		expect(run(line, clearColor(line, 23, 23, "hl"))).toBe("x !!#e03131:가!! y");
		expect(clearColor("!!#e03131:가!!", 11, 11, "hl")).toBeNull();
	});
});

describe("convertLegacyNote", () => {
	it("예전 표기를 새 표기로 바꾼다", () => {
		const note = "{{#e03131:가}} {{빨강=나}} {{#abc~다}} {{#3b82d6_라}} {#e5534b:단어|뜻}";
		expect(convertLegacyNote(note)).toBe(
			"!!#e03131:가!! ==#e5534b:나== ==#abc:다== __#3b82d6:라__ {#e5534b:단어|뜻}",
		);
	});

	it("중첩도 바꾼다", () => {
		expect(convertLegacyNote("{{#f5d33b={{#e03131:마감일}}}}")).toBe("==#f5d33b:!!#e03131:마감일!!==");
	});

	it("코드·앞머리는 그대로 둔다", () => {
		const note = ["---", "a: {{#e03131:가}}", "---", "```", "{{#e03131:가}}", "```", "`{{#e03131:가}}` {{#e03131:가}}"].join("\n");
		expect(convertLegacyNote(note).split("\n")).toEqual([
			"---",
			"a: {{#e03131:가}}",
			"---",
			"```",
			"{{#e03131:가}}",
			"```",
			"`{{#e03131:가}}` !!#e03131:가!!",
		]);
	});
});

describe("입력 도우미", () => {
	it("방금 친 기호를 알아본다", () => {
		expect(delimiterBefore("글 !!", 4)).toEqual({ kind: "fg", from: 2 });
		expect(delimiterBefore("==", 2)).toEqual({ kind: "hl", from: 0 });
		expect(delimiterBefore("정말!!!", 5)).toBeNull();
		expect(delimiterBefore("a!", 2)).toBeNull();
	});

	it("글자 바로 뒤의 기호는 여는 기호가 아니다", () => {
		expect(canOpenAt("와!!", 1)).toBe(false);
		expect(canOpenAt("!!#2f9e44:기본색!! 정말!! 대박!!", 23)).toBe(false);
		expect(canOpenAt("단어==", 2)).toBe(false);
		expect(canOpenAt("snake__", 5)).toBe(false);
		expect(canOpenAt("2==", 1)).toBe(false);
	});

	it("줄 처음, 띄어쓰기·기호 뒤의 기호는 여는 기호다", () => {
		expect(canOpenAt("!!", 0)).toBe(true);
		expect(canOpenAt("글 ==", 2)).toBe(true);
		expect(canOpenAt("(__", 1)).toBe(true);
		expect(canOpenAt("!!#e5534b:==", 10)).toBe(true);
	});

	it("열린 꾸밈을 닫는 기호인지 안다", () => {
		const line = "!!#e5534b:글!!";
		expect(closesMark(line, line.length, "fg")).toBe(true);
		expect(closesMark("정말!!", 4, "fg")).toBe(false);
	});
});

describe("fieldRange", () => {
	const fieldOf = (line: string) => {
		const node = parseLine(line).find((n) => n.type !== "mark");
		if (!node || node.type === "mark") throw new Error("위젯이 없음");
		return fieldRange(node);
	};

	it("윗주·툴팁은 뜻·설명 자리, 진행 막대는 숫자 자리를 돌려준다", () => {
		const cut = (line: string) => line.slice(...fieldOf(line));
		expect(cut("앞 {단어|뜻} 뒤")).toBe("뜻");
		expect(cut("앞 {#e03131:단어?긴 설명} 뒤")).toBe("긴 설명");
		expect(cut("앞 {70%} 뒤")).toBe("70");
	});

	it("비어 있으면 글을 넣을 자리를 돌려준다", () => {
		expect(fieldOf("{단어|}")).toEqual([4, 4]);
		expect(fieldOf("{%}")).toEqual([1, 1]);
	});
});
