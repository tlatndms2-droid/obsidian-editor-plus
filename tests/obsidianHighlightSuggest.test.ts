import { describe, expect, it } from "vitest";
import { isHighlightColorSuggest, muteObsidianHighlightSuggest } from "../src/easy/obsidianHighlightSuggest";

// Obsidian 제안 클래스와 같은 모양의 가짜
class HighlightSuggest {
	onTrigger() {
		return { start: 0 };
	}
	renderSuggestion(_value: string, el: { createDiv(cls: string): unknown }) {
		el.createDiv("highlight-swatch");
	}
}
class LinkSuggest {
	onTrigger() {
		return { start: 1 };
	}
	renderSuggestion(_value: string, el: { createDiv(cls: string): unknown }) {
		el.createDiv("suggestion-title");
	}
}

describe("Obsidian 하이라이트 색 제안 막기", () => {
	it("하이라이트 색 제안만 알아본다", () => {
		expect(isHighlightColorSuggest(new HighlightSuggest())).toBe(true);
		expect(isHighlightColorSuggest(new LinkSuggest())).toBe(false);
	});

	it("켜져 있는 동안 그 제안만 뜨지 않고, 되돌리면 원래대로", () => {
		const highlight = new HighlightSuggest();
		const link = new LinkSuggest();
		const restore = muteObsidianHighlightSuggest([link, highlight]);
		expect(highlight.onTrigger()).toBeNull();
		expect(link.onTrigger()).toEqual({ start: 1 });
		restore();
		expect(highlight.onTrigger()).toEqual({ start: 0 });
		expect(Object.prototype.hasOwnProperty.call(highlight, "onTrigger")).toBe(false);
	});

	it("목록이 없으면 아무것도 하지 않는다", () => {
		expect(() => muteObsidianHighlightSuggest(undefined)()).not.toThrow();
	});
});
