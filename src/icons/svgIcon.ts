// 인터넷에서 받은 아이콘 SVG를 거르고 Obsidian addIcon 규격(0 0 100 100)에 맞춘다. 순수 함수라 vitest로 시험한다.

export interface SvgIcon {
	// <svg> 안쪽 내용
	body: string;
	width: number;
	height: number;
}

const SHAPES = ["g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon"];
const PAINT_ATTRIBUTES = ["fill", "stroke"];
const SHAPE_ATTRIBUTES = [
	...["d", "points", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "width", "height", "transform"],
	...["fill-rule", "clip-rule", "opacity", "fill-opacity", "stroke-opacity"],
	...["stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset"],
];
// 숫자, 좌표, transform 함수, round 같은 낱말만. url(...)의 콜론·따옴표·#, 문자 참조(&)는 들어올 수 없다.
const SAFE_VALUE = /^[\w\s.,()+-]*$/;

const TAG = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
const ATTRIBUTE = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

// 허용한 그림 요소와 속성만 남긴다. 나머지 요소는 안의 내용까지 뺀다.
// 읽을 수 없는 모양이면 일부만 믿지 않고 통째로 버린다(빈 글).
export function sanitizeSvgBody(body: string): string {
	let out = "";
	const open: { name: string; kept: boolean }[] = [];
	let pos = 0;
	while (pos < body.length) {
		const start = body.indexOf("<", pos);
		if (start < 0) break;
		TAG.lastIndex = start;
		const tag = TAG.exec(body);
		if (!tag) return "";
		pos = TAG.lastIndex;
		const [, closing, name, attributes, selfClosing] = tag;

		if (closing) {
			const last = open.pop();
			if (last?.name !== name) return "";
			if (last.kept) out += `</${name}>`;
			continue;
		}
		const kept = SHAPES.includes(name) && open.every((parent) => parent.kept);
		if (kept) out += `<${name}${safeAttributes(attributes)}${selfClosing ? "/" : ""}>`;
		if (!selfClosing) open.push({ name, kept });
	}
	return open.length === 0 ? out : "";
}

function safeAttributes(text: string): string {
	let out = "";
	for (let match = ATTRIBUTE.exec(text); match; match = ATTRIBUTE.exec(text)) {
		const [, name, double, single] = match;
		const value = double ?? single;
		// 정해진 색이 있어도 테마 색을 따르게 한다.
		if (PAINT_ATTRIBUTES.includes(name)) out += ` ${name}="${value === "none" || value === "transparent" ? "none" : "currentColor"}"`;
		else if (SHAPE_ATTRIBUTES.includes(name) && SAFE_VALUE.test(value) && !/url\s*\(/i.test(value)) out += ` ${name}="${value}"`;
	}
	return out;
}

const OBSIDIAN_SIZE = 100;
const LUCIDE_SIZE = 24;

// addIcon에 넣을 내용. 쓸 수 있는 그림이 없으면 null.
export function toObsidianIcon(icon: SvgIcon): string | null {
	const size = Math.max(icon.width, icon.height);
	if (!(icon.width > 0 && icon.height > 0 && Number.isFinite(size))) return null;
	let body = sanitizeSvgBody(icon.body);
	if (!body) return null;
	// 24칸에 굵기 2인 선은 Obsidian 기본 아이콘과 같은 규격이다. 굵기를 비워 두면
	// Obsidian이 자리마다 정한 굵기(--icon-stroke)를 물려받아 옆의 기본 아이콘과 같아진다.
	if (size === LUCIDE_SIZE) body = body.replace(/ stroke-width="2"/g, "");
	const scale = OBSIDIAN_SIZE / size;
	const left = ((size - icon.width) / 2) * scale;
	const top = ((size - icon.height) / 2) * scale;
	return `<g transform="translate(${left} ${top}) scale(${scale})" fill="currentColor" stroke="none">${body}</g>`;
}
