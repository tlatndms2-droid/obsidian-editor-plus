import { Notice, setIcon, Setting } from "obsidian";
import type EditorPlusPlugin from "../main";
import type { ToolItem } from "../settings/data";
import { AddToolModal } from "../toolbar/AddToolModal";
import { IconModal } from "../toolbar/IconModal";
import {
	createDefaultToolbars,
	DropTarget,
	getAt,
	GroupTool,
	insertAt,
	ItemPath,
	moveItem,
	removeAt,
	TOOLBAR_LABELS,
	ToolbarId,
} from "../toolbar/model";
import { describeTool, renderToolbar } from "../toolbar/render";
import { ConfirmModal } from "./controls";

// ✕ 뒤 "되돌리기" 알림이 떠 있는 시간 (UI 문서 05쪽)
const UNDO_NOTICE_MS = 5000;

// 탭을 다시 그려도 남아야 하는 화면 상태. data.json에는 쓰지 않는다.
export interface ToolbarTabState {
	toolbar: ToolbarId;
	expanded: Set<GroupTool>;
}

export function createToolbarTabState(): ToolbarTabState {
	return { toolbar: "top", expanded: new Set() };
}

// 툴바 탭 (UI 문서 05쪽): 툴바 고르기 · 지금 모습 · 도구 행 · 아래 버튼
export function renderToolbarTab(
	container: HTMLElement,
	plugin: EditorPlusPlugin,
	state: ToolbarTabState,
	rerender: () => void,
	flashIndex?: number,
): void {
	const list = plugin.settings.toolbars[state.toolbar];
	const changed = (flash?: number) => plugin.toolbarsChanged(state.toolbar, flash);

	renderPicker(container.createDiv({ cls: "ep-seg" }), state, rerender);

	new Setting(container)
		.setClass("ep-toolbar-enabled")
		.setName(`${TOOLBAR_LABELS[state.toolbar]} 사용`)
		.setDesc("꺼도 아래 도구 구성은 그대로 남아요.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.toolbarEnabled[state.toolbar]).onChange((on) => {
				plugin.settings.toolbarEnabled[state.toolbar] = on;
				changed();
			}),
		);

	const now = container.createDiv({ cls: "ep-now" });
	now.createSpan({ cls: "ep-now-label", text: "지금 모습" });
	// 설정 안에서는 눌러도 명령을 실행하지 않는다. 모양만 보여 준다.
	renderToolbar(now.createDiv(), plugin.app, list, { onRun: () => {}, flashIndex });

	const rows = container.createDiv({ cls: "ep-tool-list" });
	const drag = createDragController(list, () => changed());
	list.forEach((item, i) => {
		renderRow(rows, plugin, state, list, item, [i], drag, changed, rerender);
		if (item.type === "group" && state.expanded.has(item)) {
			item.items.forEach((child, j) => renderRow(rows, plugin, state, list, child, [i, j], drag, changed, rerender));
		}
	});
	if (list.length === 0) rows.createDiv({ cls: "ep-tool-empty", text: "도구가 없어요. 아래 \"도구 추가\"로 넣어요." });

	renderBottomButtons(container.createDiv({ cls: "ep-tool-actions" }), plugin, state, list, changed, rerender);
}

function renderPicker(picker: HTMLElement, state: ToolbarTabState, rerender: () => void): void {
	for (const id of ["top", "drag"] as ToolbarId[]) {
		const button = picker.createEl("button", { text: TOOLBAR_LABELS[id] });
		button.toggleClass("is-active", state.toolbar === id);
		button.addEventListener("click", () => {
			state.toolbar = id;
			rerender();
		});
	}
}

function renderRow(
	rows: HTMLElement,
	plugin: EditorPlusPlugin,
	state: ToolbarTabState,
	list: ToolItem[],
	item: ToolItem,
	path: ItemPath,
	drag: DragController,
	changed: (flash?: number) => void,
	rerender: () => void,
): void {
	const look = describeTool(plugin.app, item);
	const row = rows.createDiv({ cls: "ep-tool-item" });
	row.dataset.path = path.join(".");
	row.toggleClass("is-child", path.length === 2);
	row.toggleClass("is-separator", item.type === "separator");
	row.toggleClass("is-missing", look.missing);

	const handle = row.createSpan({ cls: "ep-tool-handle", attr: { "aria-label": "끌어서 옮기기" } });
	setIcon(handle, "grip-vertical");
	drag.attach(row, handle, path, item.type === "group");

	if (item.type === "separator") {
		row.createDiv({ cls: "ep-tool-sep-line" });
		row.createSpan({ cls: "ep-tool-name", text: "구분선" });
	} else {
		setIcon(row.createSpan({ cls: "ep-tool-icon" }), look.icon);
		row.createSpan({ cls: "ep-tool-name", text: look.name });
		row.createSpan({ cls: "ep-tool-source", text: look.source });
	}
	row.createDiv({ cls: "ep-tool-fill" });

	if (item.type === "group") {
		const isOpen = state.expanded.has(item);
		addRowButton(row, isOpen ? "chevron-down" : "chevron-right", isOpen ? "접기" : "펼치기", () => {
			if (isOpen) state.expanded.delete(item);
			else state.expanded.add(item);
			rerender();
		});
	}
	if (item.type !== "separator") {
		addRowButton(row, "pencil", "아이콘과 이름 고치기", () => {
			new IconModal(
				plugin,
				{ title: "아이콘 · 이름", icon: look.icon, name: look.name, confirmText: "저장" },
				(choice) => {
					item.icon = choice.icon;
					item.name = choice.name;
					changed();
				},
			).open();
		});
	}
	addRowButton(row, "x", "빼기", () => {
		const removed = removeAt(list, path);
		if (!removed) return;
		changed();
		showUndoNotice(look.name, () => {
			insertAt(list, path, removed);
			changed();
		});
	});
}

function addRowButton(row: HTMLElement, icon: string, label: string, onClick: () => void): void {
	const button = row.createEl("button", { cls: "ep-tool-row-button clickable-icon", attr: { "aria-label": label } });
	setIcon(button, icon);
	button.addEventListener("click", onClick);
}

function showUndoNotice(name: string, undo: () => void): void {
	let notice: Notice | undefined;
	const message = createFragment((f) => {
		f.appendText(`"${name}"을(를) 뺐어요. `);
		const button = f.createEl("button", { cls: "ep-undo-button", text: "되돌리기" });
		button.addEventListener("click", () => {
			undo();
			notice?.hide();
		});
	});
	notice = new Notice(message, UNDO_NOTICE_MS);
}

function renderBottomButtons(
	bar: HTMLElement,
	plugin: EditorPlusPlugin,
	state: ToolbarTabState,
	list: ToolItem[],
	changed: (flash?: number) => void,
	rerender: () => void,
): void {
	const add = (icon: string, text: string, onClick: () => void) => {
		const button = bar.createEl("button", { cls: "ep-tool-action" });
		setIcon(button.createSpan(), icon);
		button.createSpan({ text });
		button.addEventListener("click", onClick);
	};
	add("plus", "도구 추가", () => new AddToolModal(plugin.app, plugin, state.toolbar).open());
	add("minus", "구분선", () => {
		list.push({ type: "separator" });
		changed(list.length - 1);
	});
	add("folder-plus", "묶음 만들기", () => {
		new IconModal(plugin, { title: "묶음 만들기", icon: "folder", name: "새 묶음", confirmText: "만들기" }, (choice) => {
			const group: GroupTool = { type: "group", icon: choice.icon, name: choice.name, items: [] };
			list.push(group);
			state.expanded.add(group);
			changed(list.length - 1);
		}).open();
	});
	add("rotate-ccw", "처음 구성으로", () => {
		new ConfirmModal(plugin.app, {
			title: `${TOOLBAR_LABELS[state.toolbar]}를 처음 구성으로 되돌릴까요?`,
			text: "넣은 도구와 묶음이 빠지고 기본 도구만 남아요.",
			confirmText: "되돌리기",
			onConfirm: () => {
				list.splice(0, list.length, ...createDefaultToolbars()[state.toolbar]);
				state.expanded.clear();
				changed();
			},
		}).open();
	});
}

// ───── 끌어 놓기 ─────

interface DragController {
	attach(row: HTMLElement, handle: HTMLElement, path: ItemPath, isGroup: boolean): void;
}

const DROP_CLASSES = ["drop-before", "drop-after", "drop-inside"];

// 손잡이로만 끌기를 시작한다. 놓을 자리에 보라 줄, 묶음 위면 묶음 테두리를 보인다.
function createDragController(list: ToolItem[], onMoved: () => void): DragController {
	let dragging: ItemPath | null = null;

	const positionFor = (row: HTMLElement, evt: DragEvent, isGroup: boolean): DropTarget["position"] => {
		const rect = row.getBoundingClientRect();
		const ratio = (evt.clientY - rect.top) / rect.height;
		if (isGroup && ratio > 0.25 && ratio < 0.75) return "inside";
		return ratio < 0.5 ? "before" : "after";
	};

	return {
		attach(row, handle, path, isGroup) {
			handle.addEventListener("mousedown", () => (row.draggable = true));
			row.addEventListener("dragstart", (evt) => {
				dragging = path;
				evt.dataTransfer?.setData("text/plain", path.join("."));
				row.addClass("is-dragging");
			});
			row.addEventListener("dragend", () => {
				dragging = null;
				row.draggable = false;
				row.removeClass("is-dragging");
			});
			row.addEventListener("dragover", (evt) => {
				if (!dragging) return;
				evt.preventDefault();
				row.removeClasses(DROP_CLASSES);
				row.addClass(`drop-${positionFor(row, evt, isGroup)}`);
			});
			row.addEventListener("dragleave", () => row.removeClasses(DROP_CLASSES));
			row.addEventListener("drop", (evt) => {
				evt.preventDefault();
				row.removeClasses(DROP_CLASSES);
				if (!dragging) return;
				const target: DropTarget = { path, position: positionFor(row, evt, isGroup) };
				const draggedIsGroup = getAt(list, dragging)?.type === "group";
				if (moveItem(list, dragging, target)) onMoved();
				else if (draggedIsGroup && (target.position === "inside" || path.length === 2)) {
					new Notice("묶음 안에는 묶음을 넣을 수 없어요.");
				}
				dragging = null;
			});
		},
	};
}
