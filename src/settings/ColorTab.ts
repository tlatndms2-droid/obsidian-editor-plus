import { setIcon, Setting } from "obsidian";
import type EditorPlusPlugin from "../main";
import { ColorPickerModal } from "./ColorPickerModal";
import { ConfirmModal } from "./controls";
import { ColorEntry, DEFAULT_COLORS } from "./data";

const NEW_COLOR_NAME = "새 색";
const NEW_COLOR_HEX = "#e8590c";

// 색 탭 (UI 문서 07쪽): 색 목록(끌기·이름·✕) · 색 추가 · 기본 색으로
export function renderColorTab(container: HTMLElement, plugin: EditorPlusPlugin, rerender: () => void): void {
	const colors = plugin.settings.colors;
	const changed = () => {
		plugin.colorsChanged();
		rerender();
	};

	container.createDiv({ cls: "ep-color-help", text: "글자색·하이라이트·밑줄이 이 목록을 함께 써요. 순서대로 색 목록에 나와요." });

	const list = container.createDiv({ cls: "ep-color-list" });
	const drag = createRowDrag(colors, changed);
	colors.forEach((color, i) => renderColorRow(list, plugin, colors, color, i, drag, changed));
	if (colors.length === 0) list.createDiv({ cls: "ep-tool-empty", text: "색이 없어요. 아래 \"색 추가\"로 넣어요." });

	const actions = container.createDiv({ cls: "ep-tool-actions" });
	const add = actions.createEl("button", { cls: "mod-cta ep-color-add" });
	setIcon(add.createSpan(), "plus");
	add.createSpan({ text: "색 추가" });
	add.addEventListener("click", () => {
		new ColorPickerModal(plugin.app, {
			hex: NEW_COLOR_HEX,
			confirmText: "추가",
			onConfirm: (hex) => {
				colors.push({ id: newColorId(), name: NEW_COLOR_NAME, hex });
				changed();
				focusLastName(container);
			},
		}).open();
	});
	actions.createDiv({ cls: "ep-tool-fill" });
	const reset = actions.createEl("button", { cls: "ep-tool-action" });
	setIcon(reset.createSpan(), "rotate-ccw");
	reset.createSpan({ text: "기본 색으로" });
	reset.addEventListener("click", () => {
		new ConfirmModal(plugin.app, {
			title: "색 목록을 처음 6색으로 되돌릴까요?",
			text: "더한 색이 빠져요. 이미 노트에 칠한 글은 그대로예요.",
			confirmText: "되돌리기",
			onConfirm: () => {
				colors.splice(0, colors.length, ...DEFAULT_COLORS.map((c) => ({ ...c })));
				changed();
			},
		}).open();
	});

	container.createDiv({ cls: "ep-color-help", text: "노트에는 색 코드로 남아요: 글자색 !!#색:글!!, 하이라이트 ==#색:글==, 밑줄 __#색:글__." });
	renderEasyMarkdownSection(container, plugin);
}

// Easy Markdown 설정 (PLAN.md 9단계): 하이라이트를 배경 전체로 칠할지, 아래 절반(형광펜)만 칠할지.
function renderEasyMarkdownSection(container: HTMLElement, plugin: EditorPlusPlugin): void {
	new Setting(container).setName("Easy Markdown").setHeading();
	new Setting(container)
		.setName("하이라이트 모양")
		.setDesc("색 하이라이트(==#색:글==)를 칠하는 모양.")
		.addDropdown((dropdown) =>
			dropdown
				.addOption("full", "배경 전체")
				.addOption("half", "아래 절반 (형광펜)")
				.setValue(plugin.settings.easyMarkdown.highlightStyle)
				.onChange((value) => {
					plugin.settings.easyMarkdown.highlightStyle = value === "half" ? "half" : "full";
					plugin.easyMarkdownChanged();
				}),
		);
}

function renderColorRow(
	list: HTMLElement,
	plugin: EditorPlusPlugin,
	colors: ColorEntry[],
	color: ColorEntry,
	index: number,
	drag: RowDrag,
	changed: () => void,
): void {
	const row = list.createDiv({ cls: "ep-color-row" });
	const handle = row.createSpan({ cls: "ep-tool-handle", attr: { "aria-label": "끌어서 옮기기" } });
	setIcon(handle, "grip-vertical");
	drag.attach(row, handle, index);

	const swatch = row.createEl("button", { cls: "ep-swatch", attr: { "aria-label": "색 바꾸기" } });
	swatch.style.backgroundColor = color.hex;
	swatch.addEventListener("click", () => {
		new ColorPickerModal(plugin.app, {
			hex: color.hex,
			confirmText: "바꾸기",
			onConfirm: (hex) => {
				color.hex = hex;
				changed();
			},
		}).open();
	});

	const name = row.createEl("input", { cls: "ep-color-name", attr: { type: "text" } });
	name.value = color.name;
	// 쓰는 동안 다시 그리면 커서를 잃으니, 저장만 하고 그리지 않는다.
	name.addEventListener("input", () => {
		color.name = name.value;
		plugin.colorsChanged();
	});

	row.createSpan({ cls: "ep-color-hex", text: color.hex });
	const remove = row.createEl("button", { cls: "ep-tool-row-button clickable-icon", attr: { "aria-label": "빼기" } });
	setIcon(remove, "x");
	remove.addEventListener("click", () => {
		colors.splice(index, 1);
		changed();
	});
}

function newColorId(): string {
	return `c${Date.now().toString(36)}`;
}

// 다시 그린 뒤 새 색의 이름 칸에 커서를 둔다.
function focusLastName(container: HTMLElement): void {
	window.setTimeout(() => {
		const inputs = container.ownerDocument.querySelectorAll<HTMLInputElement>(".ep-color-name");
		const last = inputs[inputs.length - 1];
		last?.focus();
		last?.select();
	}, 0);
}

// ───── 끌어서 순서 바꾸기 ─────

interface RowDrag {
	attach(row: HTMLElement, handle: HTMLElement, index: number): void;
}

function createRowDrag(colors: ColorEntry[], onMoved: () => void): RowDrag {
	let dragging: number | null = null;
	const isAfter = (row: HTMLElement, evt: DragEvent) => {
		const rect = row.getBoundingClientRect();
		return evt.clientY - rect.top > rect.height / 2;
	};

	return {
		attach(row, handle, index) {
			handle.addEventListener("mousedown", () => (row.draggable = true));
			row.addEventListener("dragstart", (evt) => {
				dragging = index;
				evt.dataTransfer?.setData("text/plain", String(index));
				row.addClass("is-dragging");
			});
			row.addEventListener("dragend", () => {
				dragging = null;
				row.draggable = false;
				row.removeClass("is-dragging");
			});
			row.addEventListener("dragover", (evt) => {
				if (dragging === null) return;
				evt.preventDefault();
				const after = isAfter(row, evt);
				row.toggleClass("drop-before", !after);
				row.toggleClass("drop-after", after);
			});
			row.addEventListener("dragleave", () => row.removeClasses(["drop-before", "drop-after"]));
			row.addEventListener("drop", (evt) => {
				evt.preventDefault();
				row.removeClasses(["drop-before", "drop-after"]);
				if (dragging === null || dragging === index) return;
				const [moved] = colors.splice(dragging, 1);
				let target = index + (isAfter(row, evt) ? 1 : 0);
				if (dragging < target) target -= 1;
				colors.splice(target, 0, moved);
				dragging = null;
				onMoved();
			});
		},
	};
}
