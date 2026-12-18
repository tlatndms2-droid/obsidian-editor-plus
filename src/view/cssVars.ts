import type { ViewSettings } from "../settings/data";
import { getViewValue } from "./viewValues";

// 보기 설정 값 하나를 body의 CSS 변수 하나로 옮기는 규칙.
// Obsidian이 이미 쓰는 변수(--line-height-normal 등)는 그 변수를 덮어쓰고,
// 없는 것은 --ep-* 변수와 body 클래스(flag)로 켤 때만 styles.css 규칙이 작동하게 한다.
// 값이 없으면 변수와 클래스를 지워서 테마 기본값이 그대로 보인다.
interface CssVarRule {
	path: string;
	cssVar: string;
	unit: string;
	flag?: string;
	format?: (value: string | number) => string;
}

const HEADING_LEVELS = [1, 2, 3, 4, 5, 6];

export const CSS_VAR_RULES: CssVarRule[] = [
	{ path: "font", cssVar: "--font-text", unit: "", format: (v) => `"${String(v).replace(/"/g, "")}"` },
	// Obsidian 1.15 본문은 --font-weight를 읽지 않아서 직접 넣는다.
	{ path: "weight", cssVar: "--ep-font-weight", unit: "", flag: "ep-font-weight" },
	{ path: "letterSpacing", cssVar: "--ep-letter-spacing", unit: "em", flag: "ep-letter-spacing" },
	{ path: "emphasisScale", cssVar: "--ep-emphasis-scale", unit: "em", flag: "ep-emphasis-scale" },
	{ path: "lineHeight", cssVar: "--line-height-normal", unit: "" },
	{ path: "paragraphGap", cssVar: "--ep-paragraph-gap", unit: "px", flag: "ep-paragraph-gap" },
	{ path: "indent", cssVar: "--ep-indent", unit: "em", flag: "ep-indent" },
	{ path: "firstLineIndent", cssVar: "--ep-first-line", unit: "em", flag: "ep-first-line" },
	...HEADING_LEVELS.flatMap((n): CssVarRule[] => [
		{ path: `headings.${n}.size`, cssVar: `--h${n}-size`, unit: "em" },
		{ path: `headings.${n}.top`, cssVar: `--ep-h${n}-top`, unit: "px", flag: `ep-h${n}-top` },
		{ path: `headings.${n}.bottom`, cssVar: `--ep-h${n}-bottom`, unit: "px", flag: `ep-h${n}-bottom` },
	]),
	{ path: "list.itemGap", cssVar: "--ep-list-item-gap", unit: "px", flag: "ep-list-item-gap" },
	{ path: "list.nestGap", cssVar: "--ep-list-nest-gap", unit: "px", flag: "ep-list-nest-gap" },
	{ path: "list.indentWidth", cssVar: "--list-indent", unit: "em" },
	{ path: "quote.padding", cssVar: "--ep-quote-padding", unit: "px", flag: "ep-quote-padding" },
	{ path: "quote.gap", cssVar: "--ep-quote-gap", unit: "px", flag: "ep-quote-gap" },
	{ path: "layout.width", cssVar: "--file-line-width", unit: "px" },
	{ path: "layout.top", cssVar: "--ep-layout-top", unit: "px", flag: "ep-layout-top" },
	{ path: "layout.bottom", cssVar: "--ep-layout-bottom", unit: "px", flag: "ep-layout-bottom" },
];

export function applyViewVars(view: ViewSettings, body: HTMLElement): void {
	for (const rule of CSS_VAR_RULES) {
		const value = getViewValue(view, rule.path);
		if (value === undefined || value === "") {
			body.style.removeProperty(rule.cssVar);
			if (rule.flag) body.removeClass(rule.flag);
			continue;
		}
		const text = rule.format ? rule.format(value) : `${value}${rule.unit}`;
		body.style.setProperty(rule.cssVar, text);
		if (rule.flag) body.addClass(rule.flag);
	}
}

export function clearViewVars(body: HTMLElement): void {
	for (const rule of CSS_VAR_RULES) {
		body.style.removeProperty(rule.cssVar);
		if (rule.flag) body.removeClass(rule.flag);
	}
}
