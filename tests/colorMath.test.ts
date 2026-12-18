import { describe, expect, it } from "vitest";
import { hexToHsv, hsvToHex, normalizeHex } from "../src/settings/colorMath";

describe("colorMath", () => {
	it("짧은 hex와 # 없는 값도 받는다", () => {
		expect(normalizeHex("ABC")).toBe("#aabbcc");
		expect(normalizeHex("#E03131")).toBe("#e03131");
		expect(normalizeHex("#12")).toBeNull();
	});

	it("hex → hsv → hex가 같은 색으로 돌아온다", () => {
		for (const hex of ["#e03131", "#f08c00", "#f5d33b", "#2f9e44", "#1c7ed6", "#7048e8", "#000000", "#ffffff"]) {
			expect(hsvToHex(hexToHsv(hex))).toBe(hex);
		}
	});
});
