import { debounce } from "obsidian";
import type { FeatureId } from "../easy/features";
import type { SvgIcon } from "../icons/svgIcon";
import { createDefaultToolbars } from "../toolbar/model";

type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export interface ViewSettings {
	// 값이 없으면 테마 기본값을 그대로 쓴다.
	font?: string;
	weight?: number;
	letterSpacing?: number;
	emphasisScale?: number;
	lineHeight?: number;
	paragraphGap?: number;
	indent?: number;
	firstLineIndent?: number;
	headings?: { [h in HeadingLevel]?: { size?: number; top?: number; bottom?: number } };
	list?: { itemGap?: number; nestGap?: number; indentWidth?: number };
	quote?: { padding?: number; gap?: number };
	layout?: { width?: number; top?: number; bottom?: number };
	openSections: string[];
	previewText: string;
}

export type ToolItem =
	| { type: "command"; commandId: string; icon?: string; name?: string }
	| { type: "separator" }
	| { type: "group"; icon: string; name: string; items: ToolItem[] };

export interface ColorEntry {
	id: string;
	name: string;
	hex: string;
}

export interface EasyMarkdownSettings {
	// 끈 기능은 노트의 글을 그대로 보여 준다.
	enabled: Record<FeatureId, boolean>;
	highlightStyle: "full" | "half";
	// px
	underlineWidth: number;
	// 본문 글자 크기에 대한 %
	rubySize: number;
	tooltipLine: "dotted" | "solid" | "none";
	progressColor: string;
	progressNumber: boolean;
}

export const DEFAULT_PROGRESS_COLOR = "#fa9898";

// 온라인에서 받은 아이콘. 그림까지 저장해 인터넷 없이도 보인다.
export interface SavedIcon extends SvgIcon {
	id: string;
}

export interface Settings {
	view: ViewSettings;
	toolbars: { top: ToolItem[]; drag: ToolItem[] };
	// 꺼도 위의 도구 구성은 남는다.
	toolbarEnabled: { top: boolean; drag: boolean };
	colors: ColorEntry[];
	// 툴바에서 고른 마지막 색 = Easy Markdown 기본색 (글자색·하이라이트·밑줄마다 따로)
	lastColor: { fg: string; hl: string; ul: string };
	easyMarkdown: EasyMarkdownSettings;
	icons: SavedIcon[];
}

// UI 디자인 문서 07쪽의 기본 6색.
export const DEFAULT_COLORS: ColorEntry[] = [
	{ id: "red", name: "빨강", hex: "#e03131" },
	{ id: "orange", name: "주황", hex: "#f08c00" },
	{ id: "yellow", name: "노랑", hex: "#f5d33b" },
	{ id: "green", name: "초록", hex: "#2f9e44" },
	{ id: "blue", name: "파랑", hex: "#1c7ed6" },
	{ id: "purple", name: "보라", hex: "#7048e8" },
];

export function createDefaultSettings(): Settings {
	return {
		view: {
			openSections: ["text", "paragraph"],
			previewText: "다음 주 일정을 먼저 정리하고, **마감일**은 ==따로 표시==한다.",
		},
		toolbars: createDefaultToolbars(),
		toolbarEnabled: { top: true, drag: true },
		colors: DEFAULT_COLORS.map((c) => ({ ...c })),
		lastColor: { fg: "red", hl: "yellow", ul: "blue" },
		easyMarkdown: {
			enabled: { fg: true, hl: true, ul: true, ruby: true, tooltip: true, progress: true },
			highlightStyle: "full",
			underlineWidth: 1.5,
			rubySize: 75,
			tooltipLine: "dotted",
			progressColor: DEFAULT_PROGRESS_COLOR,
			progressNumber: true,
		},
		icons: [],
	};
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

// 저장된 값이 있는 칸은 그 값을, 없는 칸은 기본값을 쓴다. 배열은 통째로 바꾼다.
export function mergeWithDefaults<T>(defaults: T, saved: unknown): T {
	if (!isPlainObject(defaults) || !isPlainObject(saved)) {
		// data.json이 없으면 loadData()가 null을 돌려준다.
		return (saved === undefined || saved === null ? defaults : saved) as T;
	}
	const result: Record<string, unknown> = { ...defaults };
	for (const [key, value] of Object.entries(saved)) {
		result[key] = mergeWithDefaults((defaults as Record<string, unknown>)[key], value);
	}
	return result as T;
}

// 슬라이더를 끄는 동안 매번 쓰지 않고, 손을 뗀 뒤 한 번만 저장한다.
export const SAVE_DELAY_MS = 500;

export function createSaveRequester(save: () => Promise<void>): () => void {
	return debounce(
		() => {
			save().catch((error) => console.error("editor-plus: 설정 저장 실패", error));
		},
		SAVE_DELAY_MS,
		true,
	);
}
