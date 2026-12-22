import { describe, expect, it } from "vitest";
import { iconDataUrls, iconId, iconLabel, readIcon, readSearchResult, searchUrl } from "../src/icons/iconifyData";
import { hasKorean, toEnglishQuery } from "../src/icons/searchWords";
import { sanitizeSvgBody, toObsidianIcon } from "../src/icons/svgIcon";

const PATH = '<path d="M5 4h4l3 3"/>';

describe("sanitizeSvgBody", () => {
	it("그림 요소와 속성은 그대로 둔다", () => {
		const body = '<g fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" d="M5 4h4l3-3.5a2 2 0 0 1 2 2"/><circle cx="12" cy="12" r="3"></circle></g>';
		expect(sanitizeSvgBody(body)).toBe(body);
	});

	it("script·foreignObject·style·use·image·a는 안의 내용까지 뺀다", () => {
		for (const bad of [
			"<script>alert(1)</script>",
			"<foreignObject><div><path d=\"M0 0\"/></div></foreignObject>",
			"<style>path</style>",
			'<use href="https://example.com/a.svg#x"/>',
			'<image href="https://example.com/a.png"/>',
			'<a href="javascript:alert(1)"><path d="M0 0"/></a>',
			'<animate attributeName="d" values="a"/>',
			'<SCRIPT>alert(1)</SCRIPT>',
			'<svg:script>alert(1)</svg:script>',
		]) {
			expect(sanitizeSvgBody(PATH + bad)).toBe(PATH);
		}
	});

	it("이벤트·style·href·id 같은 속성을 뺀다", () => {
		expect(sanitizeSvgBody('<path onload="alert(1)" onclick=\'x()\' style="fill:red" href="#a" xlink:href="x" id="a" class="b" d="M5 4h4l3 3"/>')).toBe(PATH);
	});

	it("외부 참조나 문자 참조가 든 값을 뺀다", () => {
		expect(sanitizeSvgBody('<path transform="url(https://example.com)" opacity="URL(x)" r="&#106;" d="M5 4h4l3 3"/>')).toBe(PATH);
	});

	it("정해진 색은 테마 색으로 바꾸고 none은 둔다", () => {
		expect(sanitizeSvgBody('<path fill="#ff0000" stroke="url(#g)"/><path fill="none" stroke="transparent"/>')).toBe(
			'<path fill="currentColor" stroke="currentColor"/><path fill="none" stroke="none"/>',
		);
	});

	it("읽을 수 없는 모양은 통째로 버린다", () => {
		for (const broken of ["<path d=\"M0 0\"", "<!-- x --><path/>", "<![CDATA[x]]>", "<g><path/>", "<g></path>", '<path d="a<b"/>', "<path onload=alert(1) />", "</g>"]) {
			expect(sanitizeSvgBody(PATH + broken)).toBe("");
		}
	});
});

describe("toObsidianIcon", () => {
	it("24칸 아이콘을 100칸으로 키우고 굵기 2는 Obsidian 굵기를 물려받게 비운다", () => {
		const icon = toObsidianIcon({ body: '<path fill="none" stroke="currentColor" stroke-width="2" d="M5 4"/>', width: 24, height: 24 });
		expect(icon).toBe(`<g transform="translate(0 0) scale(${100 / 24})" fill="currentColor" stroke="none"><path fill="none" stroke="currentColor" d="M5 4"/></g>`);
	});

	it("24칸이라도 굵기 2가 아니면 그대로 둔다", () => {
		expect(toObsidianIcon({ body: '<path stroke-width="1.5"/>', width: 24, height: 24 })).toContain('stroke-width="1.5"');
	});

	it("256칸 아이콘을 줄이고, 한쪽이 짧으면 가운데에 둔다", () => {
		expect(toObsidianIcon({ body: PATH, width: 256, height: 256 })).toContain("translate(0 0) scale(0.390625)");
		expect(toObsidianIcon({ body: PATH, width: 10, height: 20 })).toContain("translate(25 0) scale(5)");
	});

	it("남는 그림이 없거나 크기가 이상하면 null", () => {
		expect(toObsidianIcon({ body: "<script>1</script>", width: 24, height: 24 })).toBeNull();
		expect(toObsidianIcon({ body: PATH, width: 0, height: 24 })).toBeNull();
		expect(toObsidianIcon({ body: PATH, width: NaN, height: 24 })).toBeNull();
	});
});

describe("Iconify 주소와 응답", () => {
	it("검색 주소에 검색어와 세 모음만 넣는다", () => {
		expect(searchUrl("arrow left&x")).toBe("https://api.iconify.design/search?query=arrow%20left%26x&limit=64&prefixes=tabler,lucide,ph");
	});

	it("검색 결과에서 세 모음의 바른 이름만 읽는다", () => {
		expect(readSearchResult({ icons: ["tabler:folder", "mdi:home", "ph:folder-bold", "lucide:../x", 3] })).toEqual([
			{ prefix: "tabler", name: "folder" },
			{ prefix: "ph", name: "folder-bold" },
		]);
		expect(readSearchResult({ icons: [] })).toEqual([]);
		expect(readSearchResult(null)).toEqual([]);
	});

	it("모음마다 묶고, 길면 나눈다", () => {
		expect(iconDataUrls([{ prefix: "ph", name: "star" }, { prefix: "tabler", name: "a" }, { prefix: "ph", name: "sun" }])).toEqual([
			"https://api.iconify.design/tabler.json?icons=a",
			"https://api.iconify.design/ph.json?icons=star,sun",
		]);
		const many = Array.from({ length: 64 }, (_, i) => ({ prefix: "ph", name: `folder-simple-dashed-${i}` }));
		const urls = iconDataUrls(many);
		expect(urls.length).toBeGreaterThan(1);
		expect(urls.every((url) => url.length < 500)).toBe(true);
		expect(urls.flatMap((url) => url.split("=")[1].split(","))).toEqual(many.map((icon) => icon.name));
	});

	it("그림과 별명을 읽고, 돌린 별명과 없는 이름은 거른다", () => {
		const json = {
			prefix: "lucide",
			width: 24,
			height: 24,
			icons: { house: { body: PATH } },
			aliases: { home: { parent: "house" }, flipped: { parent: "house", hFlip: true } },
		};
		expect(readIcon(json, { prefix: "lucide", name: "home" })).toEqual({ body: PATH, width: 24, height: 24 });
		expect(readIcon(json, { prefix: "lucide", name: "flipped" })).toBeNull();
		expect(readIcon(json, { prefix: "lucide", name: "none" })).toBeNull();
		expect(readIcon(json, { prefix: "tabler", name: "house" })).toBeNull();
	});

	it("등록 이름과 보이는 이름", () => {
		expect(iconId({ prefix: "ph", name: "star-fill" })).toBe("ep-ph-star-fill");
		expect(iconLabel("ep-ph-star-fill")).toBe("star-fill · Phosphor");
		expect(iconLabel("folder")).toBe("folder");
	});
});

describe("toEnglishQuery", () => {
	it("자주 쓰는 한국어 말을 영어로 바꾼다", () => {
		expect(toEnglishQuery("폴더")).toBe("folder");
		expect(toEnglishQuery(" 별 ")).toBe("star");
		expect(toEnglishQuery("화살표 왼쪽")).toBe("arrow left");
		expect(toEnglishQuery("할 일")).toBe("list check");
		expect(toEnglishQuery("Folder 추가")).toBe("folder plus");
	});

	it("모르는 말은 그대로 둔다", () => {
		expect(toEnglishQuery("constructor")).toBe("constructor");
		expect(hasKorean(toEnglishQuery("뷁 폴더"))).toBe(true);
		expect(hasKorean("folder")).toBe(false);
	});
});
