import type { SvgIcon } from "./svgIcon";

// Iconify API의 주소와 응답을 다루는 순수 함수. https://iconify.design/docs/api/

const API = "https://api.iconify.design";

export interface IconCollection {
	prefix: string;
	name: string;
	license: string;
	licenseUrl: string;
}

export const COLLECTIONS: IconCollection[] = [
	{ prefix: "tabler", name: "Tabler", license: "MIT", licenseUrl: "https://github.com/tabler/tabler-icons/blob/main/LICENSE" },
	{ prefix: "lucide", name: "Lucide", license: "ISC", licenseUrl: "https://github.com/lucide-icons/lucide/blob/main/LICENSE" },
	{ prefix: "ph", name: "Phosphor", license: "MIT", licenseUrl: "https://github.com/phosphor-icons/core/blob/main/LICENSE" },
];

export const SEARCH_LIMIT = 64;
// Iconify 문서가 권하는 주소 길이(500자)를 넘지 않게 이름을 나눠 받는다.
const MAX_NAMES_LENGTH = 400;

// 한 아이콘의 이름. Obsidian에 이미 있는 이름(lucide-…)과 겹치지 않게 ep-를 붙여 등록한다.
export interface IconName {
	prefix: string;
	name: string;
}

export function iconId({ prefix, name }: IconName): string {
	return `ep-${prefix}-${name}`;
}

// 받은 아이콘은 "folder · Tabler", 나머지는 이름 그대로.
export function iconLabel(id: string): string {
	const collection = COLLECTIONS.find((c) => id.startsWith(`ep-${c.prefix}-`));
	return collection ? `${id.slice(collection.prefix.length + 4)} · ${collection.name}` : id;
}

export function searchUrl(query: string): string {
	const prefixes = COLLECTIONS.map((c) => c.prefix).join(",");
	return `${API}/search?query=${encodeURIComponent(query)}&limit=${SEARCH_LIMIT}&prefixes=${prefixes}`;
}

export function readSearchResult(json: unknown): IconName[] {
	const icons = (json as { icons?: unknown } | null)?.icons;
	if (!Array.isArray(icons)) return [];
	const names: IconName[] = [];
	for (const full of icons) {
		const match = /^([a-z0-9-]+):([a-z0-9-]+)$/.exec(String(full));
		if (match && COLLECTIONS.some((c) => c.prefix === match[1])) names.push({ prefix: match[1], name: match[2] });
	}
	return names;
}

// 모음마다, 주소가 너무 길지 않게 나눈 그림 요청 주소들.
export function iconDataUrls(icons: IconName[]): string[] {
	const urls: string[] = [];
	for (const { prefix } of COLLECTIONS) {
		let names = "";
		const flush = () => {
			if (names) urls.push(`${API}/${prefix}.json?icons=${names}`);
			names = "";
		};
		for (const icon of icons) {
			if (icon.prefix !== prefix) continue;
			if (names && names.length + icon.name.length > MAX_NAMES_LENGTH) flush();
			names += (names ? "," : "") + icon.name;
		}
		flush();
	}
	return urls;
}

interface IconifyIcon {
	body?: unknown;
	width?: number;
	height?: number;
}

interface IconifyJson {
	prefix?: string;
	width?: number;
	height?: number;
	icons?: Record<string, IconifyIcon>;
	// 이름만 다른 같은 그림
	aliases?: Record<string, { parent: string; rotate?: number; hFlip?: boolean; vFlip?: boolean }>;
}

export function readIcon(json: unknown, { prefix, name }: IconName): SvgIcon | null {
	const data = json as IconifyJson | null;
	if (data?.prefix !== prefix) return null;
	const alias = data.aliases?.[name];
	// 돌리거나 뒤집은 별명은 그대로 쓰면 다른 그림이 된다.
	if (alias && (alias.rotate || alias.hFlip || alias.vFlip)) return null;
	const icon = data.icons?.[alias ? alias.parent : name];
	if (typeof icon?.body !== "string") return null;
	// 크기가 없으면 16이 Iconify의 기본값이다.
	return { body: icon.body, width: icon.width ?? data.width ?? 16, height: icon.height ?? data.height ?? 16 };
}
