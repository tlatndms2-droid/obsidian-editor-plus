// 색 고르기 창의 색판(채도·밝기)과 색상 막대가 쓰는 HSV ↔ #hex 바꾸기.

export interface Hsv {
	h: number; // 0~360
	s: number; // 0~1
	v: number; // 0~1
}

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

// "#abc", "abc", "#aabbcc"를 "#aabbcc"로. 잘못된 값이면 null.
export function normalizeHex(input: string): string | null {
	const m = HEX_RE.exec(input.trim());
	if (!m) return null;
	const body = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
	return `#${body.toLowerCase()}`;
}

export function hexToHsv(hex: string): Hsv {
	const n = normalizeHex(hex) ?? "#000000";
	const r = parseInt(n.slice(1, 3), 16) / 255;
	const g = parseInt(n.slice(3, 5), 16) / 255;
	const b = parseInt(n.slice(5, 7), 16) / 255;
	const max = Math.max(r, g, b);
	const d = max - Math.min(r, g, b);
	let h = 0;
	if (d > 0) {
		if (max === r) h = ((g - b) / d) % 6;
		else if (max === g) h = (b - r) / d + 2;
		else h = (r - g) / d + 4;
		h *= 60;
		if (h < 0) h += 360;
	}
	return { h, s: max === 0 ? 0 : d / max, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
	const f = (k: number) => {
		const x = (k + h / 60) % 6;
		return v - v * s * Math.max(0, Math.min(x, 4 - x, 1));
	};
	const to = (c: number) => Math.round(c * 255).toString(16).padStart(2, "0");
	return `#${to(f(5))}${to(f(3))}${to(f(1))}`;
}
