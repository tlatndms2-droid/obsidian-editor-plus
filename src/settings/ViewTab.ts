import { App, Menu, Modal, Setting, setIcon } from "obsidian";
import type EditorPlusPlugin from "../main";
import { getViewValue, setViewValue, ViewValue } from "../view/viewValues";
import {
	addChoiceRow,
	addNumberRow,
	addSection,
	bindChoice,
	ChoiceField,
	fillChoiceOptions,
	NumberField,
	RowContext,
} from "./controls";

// ───── 행 정의 (기획 제안서 04쪽 구역별 항목) ─────

const FALLBACK_FONTS = ["Noto Sans KR", "Pretendard", "Malgun Gothic", "Nanum Gothic", "Nanum Myeongjo", "Segoe UI", "Georgia"];

const WEIGHT_FIELD: ChoiceField = {
	path: "weight",
	name: "굵기",
	desc: "본문 글자의 기본 두께",
	options: [
		["", "테마 기본"],
		["300", "얇게"],
		["400", "보통"],
		["500", "약간 굵게"],
	],
};

function fontField(fonts: string[]): ChoiceField {
	return {
		path: "font",
		name: "글꼴",
		desc: "노트 본문 글꼴",
		options: [["", "테마 기본"], ...fonts.map((f): [string, string] => [f, f])],
	};
}

const TEXT_FIELDS: NumberField[] = [
	{ path: "letterSpacing", name: "자간", desc: "글자 사이", unit: "em", min: -0.05, max: 0.2, step: 0.005, themeDefault: 0 },
	{ path: "emphasisScale", name: "볼드 · 하이라이트 크기", desc: "본문보다 얼마나 크게", unit: "em", min: 1, max: 1.5, step: 0.01, themeDefault: 1 },
];

const PARAGRAPH_FIELDS: NumberField[] = [
	{ path: "lineHeight", name: "줄 간격", unit: "", min: 1, max: 2.5, step: 0.05, themeDefault: 1.5 },
	{ path: "paragraphGap", name: "문단 간격", desc: "문단 앞뒤", unit: "px", min: 0, max: 48, step: 1, themeDefault: 0 },
	{ path: "indent", name: "들여쓰기", desc: "문단 왼쪽 들여쓰기 폭", unit: "em", min: 0, max: 18, step: 0.5, themeDefault: 0 },
	{ path: "firstLineIndent", name: "첫 줄", desc: "들여쓰기보다 작으면 내어쓰기", unit: "em", min: 0, max: 18, step: 0.5, themeDefault: 0 },
];

const HEADING_DEFAULT_SIZES = [1.802, 1.602, 1.424, 1.266, 1.125, 1.125];

const HEADING_FIELDS: NumberField[] = HEADING_DEFAULT_SIZES.flatMap((size, i): NumberField[] => {
	const n = i + 1;
	return [
		{ path: `headings.${n}.size`, name: `H${n} 크기`, unit: "em", min: 0.8, max: 3, step: 0.01, themeDefault: size },
		{ path: `headings.${n}.top`, name: `H${n} 위 간격`, unit: "px", min: 0, max: 64, step: 1, themeDefault: 0 },
		{ path: `headings.${n}.bottom`, name: `H${n} 아래 간격`, unit: "px", min: 0, max: 64, step: 1, themeDefault: 0 },
	];
});

const LIST_FIELDS: NumberField[] = [
	{ path: "list.itemGap", name: "항목 사이", unit: "px", min: 0, max: 24, step: 1, themeDefault: 0 },
	{ path: "list.nestGap", name: "상위 ↔ 하위 사이", desc: "읽기 모드에서 보여요", unit: "px", min: 0, max: 24, step: 1, themeDefault: 0 },
	{ path: "list.indentWidth", name: "들여쓰기 폭", unit: "em", min: 1, max: 5, step: 0.05, themeDefault: 2.25 },
];

const QUOTE_FIELDS: NumberField[] = [
	{ path: "quote.padding", name: "안쪽 여백", unit: "px", min: 0, max: 40, step: 1, themeDefault: 0 },
	{ path: "quote.gap", name: "앞뒤 간격", unit: "px", min: 0, max: 40, step: 1, themeDefault: 16 },
];

const LAYOUT_FIELDS: NumberField[] = [
	{ path: "layout.width", name: "본문 너비", desc: "읽기 좋은 줄 길이가 켜져 있을 때", unit: "px", min: 400, max: 1600, step: 10, themeDefault: 700 },
	{ path: "layout.top", name: "위 여백", unit: "px", min: 0, max: 200, step: 1, themeDefault: 0 },
	{ path: "layout.bottom", name: "아래 여백", unit: "px", min: 0, max: 600, step: 1, themeDefault: 0 },
];

const SECTIONS: { id: string; title: string; fields: NumberField[]; choices?: (fonts: string[]) => ChoiceField[] }[] = [
	{ id: "text", title: "글자", fields: TEXT_FIELDS, choices: (fonts) => [fontField(fonts), WEIGHT_FIELD] },
	{ id: "paragraph", title: "문단", fields: PARAGRAPH_FIELDS },
	{ id: "heading", title: "헤딩", fields: HEADING_FIELDS },
	{ id: "list", title: "목록", fields: LIST_FIELDS },
	{ id: "quote", title: "인용구 · 콜아웃", fields: QUOTE_FIELDS },
	{ id: "layout", title: "레이아웃", fields: LAYOUT_FIELDS },
];

// 도구 줄 "크기"는 본문 크기가 아니라 볼드·하이라이트·헤딩 크기만 고른다 (기획 제안서 04·06쪽).
const SIZE_SHORTCUTS: { path: string; label: string; section: string }[] = [
	{ path: "emphasisScale", label: "볼드 · 하이라이트 크기", section: "text" },
	...HEADING_DEFAULT_SIZES.map((_, i) => ({ path: `headings.${i + 1}.size`, label: `H${i + 1} 크기`, section: "heading" })),
];

const LINE_HEIGHT_PRESETS = [1.2, 1.4, 1.5, 1.6, 1.8, 2];

// 노트에 남지 않는 보기 설정 안의 화면 상태. 전체 기본값으로 되돌릴 때 남긴다.
const UI_STATE_KEYS = ["openSections", "previewText"] as const;

const RULER_MAX_EM = 18;

// ───── 글꼴 목록 ─────

let fontListPromise: Promise<string[]> | null = null;
let loadedFonts: string[] | null = null;

// 이 PC에 깔린 글꼴을 읽는다. 읽을 수 없으면 자주 쓰는 글꼴 몇 개로 대신한다.
function loadFonts(): Promise<string[]> {
	if (!fontListPromise) {
		const query = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts;
		fontListPromise = (query ? query() : Promise.resolve([]))
			.then((fonts) => {
				const families = [...new Set(fonts.map((f) => f.family))].sort((a, b) => a.localeCompare(b));
				loadedFonts = families.length > 0 ? families : FALLBACK_FONTS;
				return loadedFonts;
			})
			.catch((error) => {
				console.warn("editor-plus: 글꼴 목록을 읽지 못해 기본 목록을 씁니다.", error);
				return FALLBACK_FONTS;
			});
	}
	return fontListPromise;
}

// ───── 탭 그리기 ─────

export function renderViewTab(container: HTMLElement, plugin: EditorPlusPlugin, rerender: () => void): void {
	const syncs: (() => void)[] = [];
	const view = plugin.settings.view;

	const syncAll = () => syncs.forEach((sync) => sync());
	const ctx: RowContext = {
		get: (path) => getViewValue(plugin.settings.view, path),
		set: (path, value: ViewValue) => {
			setViewValue(plugin.settings.view, path, value);
			plugin.applyView();
			plugin.requestSave();
			syncAll();
		},
		onSync: (sync) => syncs.push(sync),
	};

	const openSection = (id: string, open: boolean) => {
		const sections = new Set(view.openSections);
		if (open) sections.add(id);
		else sections.delete(id);
		view.openSections = [...sections];
		plugin.requestSave();
	};

	// 크기 메뉴에서 고른 행으로 가서 숫자칸에 커서를 둔다.
	const focusRow = (path: string, section: string) => {
		if (!view.openSections.includes(section)) {
			openSection(section, true);
			rerender();
		}
		const input = container.ownerDocument.querySelector<HTMLInputElement>(
			`.ep-row[data-path="${path}"] .ep-num-input`,
		);
		input?.scrollIntoView({ block: "center" });
		input?.focus();
	};

	const resetAll = () => {
		for (const key of Object.keys(view) as (keyof typeof view)[]) {
			if (!(UI_STATE_KEYS as readonly string[]).includes(key)) delete view[key];
		}
		plugin.applyView();
		plugin.requestSave();
		syncAll();
	};

	// 화면은 바로 그리고, 이 PC 글꼴 목록(처음엔 몇 초 걸림)은 다 읽은 뒤 글꼴 칸에만 채운다.
	const fonts = loadedFonts ?? FALLBACK_FONTS;
	renderToolRow(container.createDiv({ cls: "ep-tool-row" }), plugin, ctx, fonts, focusRow, resetAll);
	renderRuler(container.createDiv({ cls: "ep-ruler" }), ctx);
	renderPreview(container.createDiv(), plugin);
	const sectionsEl = container.createDiv({ cls: "ep-sections" });
	for (const section of SECTIONS) {
		const body = addSection(sectionsEl, section.title, view.openSections.includes(section.id), (open) =>
			openSection(section.id, open),
		);
		for (const choice of section.choices?.(fonts) ?? []) addChoiceRow(body, choice, ctx);
		for (const field of section.fields) addNumberRow(body, field, ctx);
	}
	syncAll();

	if (!loadedFonts) {
		loadFonts().then((all) => {
			container.querySelectorAll<HTMLSelectElement>('select[data-path="font"]').forEach((select) => {
				fillChoiceOptions(select, fontField(all).options);
			});
			syncAll();
		});
	}
}

function renderToolRow(
	row: HTMLElement,
	plugin: EditorPlusPlugin,
	ctx: RowContext,
	fonts: string[],
	focusRow: (path: string, section: string) => void,
	resetAll: () => void,
): void {
	bindChoice(row.createEl("select", { cls: "dropdown ep-tool-font" }), fontField(fonts), ctx);
	bindChoice(row.createEl("select", { cls: "dropdown ep-tool-weight" }), WEIGHT_FIELD, ctx);

	const sizeButton = row.createEl("button", { cls: "ep-tool-button", text: "크기" });
	setIcon(sizeButton.createSpan({ cls: "ep-tool-caret" }), "chevron-down");
	sizeButton.addEventListener("click", (evt) => {
		const menu = new Menu();
		for (const item of SIZE_SHORTCUTS) {
			const value = ctx.get(item.path);
			menu.addItem((m) =>
				m.setTitle(value === undefined ? item.label : `${item.label}  ${value}em`).onClick(() => focusRow(item.path, item.section)),
			);
		}
		menu.showAtMouseEvent(evt);
	});

	const lineButton = row.createEl("button", { cls: "ep-tool-button ep-tool-line-height" });
	const lineLabel = lineButton.createSpan();
	setIcon(lineButton.createSpan({ cls: "ep-tool-caret" }), "chevron-down");
	lineButton.addEventListener("click", (evt) => {
		const current = ctx.get("lineHeight");
		const menu = new Menu();
		menu.addItem((m) => m.setTitle("테마 기본").setChecked(current === undefined).onClick(() => ctx.set("lineHeight", undefined)));
		for (const preset of LINE_HEIGHT_PRESETS) {
			menu.addItem((m) => m.setTitle(`${preset}x`).setChecked(current === preset).onClick(() => ctx.set("lineHeight", preset)));
		}
		menu.showAtMouseEvent(evt);
	});
	ctx.onSync(() => {
		const value = ctx.get("lineHeight");
		lineLabel.setText(value === undefined ? "줄 간격" : `${value}x`);
	});

	row.createDiv({ cls: "ep-tool-spacer" });

	const resetButton = row.createEl("button", { cls: "ep-tool-button ep-reset-all" });
	setIcon(resetButton.createSpan(), "rotate-ccw");
	resetButton.createSpan({ text: "전체 기본값" });
	resetButton.addEventListener("click", () => new ConfirmResetModal(plugin.app, resetAll).open());
}

// 위 삼각형은 첫 줄 들여쓰기, 아래 삼각형은 들여쓰기 폭 (UI 문서 03쪽 2번)
function renderRuler(ruler: HTMLElement, ctx: RowContext): void {
	for (let em = 0; em <= RULER_MAX_EM; em += 2) {
		const tick = ruler.createSpan({ cls: "ep-ruler-tick", text: String(em) });
		tick.style.left = `${(em / RULER_MAX_EM) * 100}%`;
	}
	const firstHandle = ruler.createDiv({ cls: "ep-ruler-handle ep-ruler-first", attr: { "aria-label": "첫 줄 들여쓰기" } });
	const indentHandle = ruler.createDiv({ cls: "ep-ruler-handle ep-ruler-indent", attr: { "aria-label": "들여쓰기 폭" } });

	const currentIndent = () => {
		const v = ctx.get("indent");
		return typeof v === "number" ? v : 0;
	};
	const currentFirst = () => {
		const v = ctx.get("firstLineIndent");
		return typeof v === "number" ? v : currentIndent();
	};

	const drag = (handle: HTMLElement, path: string) => {
		handle.addEventListener("pointerdown", (down) => {
			down.preventDefault();
			handle.setPointerCapture(down.pointerId);
			const move = (evt: PointerEvent) => {
				const rect = ruler.getBoundingClientRect();
				const ratio = Math.min(Math.max((evt.clientX - rect.left) / rect.width, 0), 1);
				ctx.set(path, Math.round(ratio * RULER_MAX_EM * 2) / 2);
			};
			const up = () => {
				handle.removeEventListener("pointermove", move);
				handle.removeEventListener("pointerup", up);
			};
			handle.addEventListener("pointermove", move);
			handle.addEventListener("pointerup", up);
		});
	};
	drag(firstHandle, "firstLineIndent");
	drag(indentHandle, "indent");

	ctx.onSync(() => {
		firstHandle.style.left = `${(currentFirst() / RULER_MAX_EM) * 100}%`;
		indentHandle.style.left = `${(currentIndent() / RULER_MAX_EM) * 100}%`;
	});
}

// 지금 테마로 그리는 예시. 문단 글은 직접 고쳐 쓸 수 있고 data.json에 남는다 (UI 문서 03쪽 3번).
function renderPreview(holder: HTMLElement, plugin: EditorPlusPlugin): void {
	const box = holder.createDiv({ cls: "ep-preview markdown-preview-view markdown-rendered" });
	box.createEl("h3", { text: "회의 메모" });
	const paragraph = box.createEl("p", { cls: "ep-preview-text", attr: { contenteditable: "true", spellcheck: "false" } });
	box.createEl("ul").createEl("li", { text: "목록 항목 하나" });
	box.createEl("blockquote").createEl("p", { text: "인용구 한 줄" });

	renderInlineMarks(paragraph, plugin.settings.view.previewText);
	// 고치는 동안에는 **굵게**, ==하이라이트== 표시를 그대로 보여 주고, 다 고치면 다시 그린다.
	paragraph.addEventListener("focus", () => {
		paragraph.setText(plugin.settings.view.previewText);
	});
	paragraph.addEventListener("blur", () => {
		plugin.settings.view.previewText = paragraph.textContent ?? "";
		plugin.requestSave();
		renderInlineMarks(paragraph, plugin.settings.view.previewText);
	});
	paragraph.addEventListener("keydown", (evt) => {
		if (evt.key === "Enter") {
			evt.preventDefault();
			paragraph.blur();
		}
	});
}

function renderInlineMarks(el: HTMLElement, text: string): void {
	el.empty();
	for (const part of text.split(/(\*\*[^*]+\*\*|==[^=]+==)/)) {
		if (part.startsWith("**") && part.endsWith("**") && part.length > 4) el.createEl("strong", { text: part.slice(2, -2) });
		else if (part.startsWith("==") && part.endsWith("==") && part.length > 4) el.createEl("mark", { text: part.slice(2, -2) });
		else if (part) el.appendText(part);
	}
}

class ConfirmResetModal extends Modal {
	constructor(app: App, private onConfirm: () => void) {
		super(app);
	}

	onOpen(): void {
		this.setTitle("보기 설정을 모두 기본값으로 되돌릴까요?");
		this.contentEl.createEl("p", { text: "모든 항목이 테마 기본값으로 돌아가요. 노트 파일은 바뀌지 않아요." });
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("취소").onClick(() => this.close()))
			.addButton((b) =>
				b
					.setButtonText("되돌리기")
					.setWarning()
					.onClick(() => {
						this.onConfirm();
						this.close();
					}),
			);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
