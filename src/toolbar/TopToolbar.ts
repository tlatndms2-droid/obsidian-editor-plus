import { EditorView, ViewPlugin } from "@codemirror/view";
import { Editor, ItemView, MarkdownView, Menu, setIcon, setTooltip } from "obsidian";
import { frameInTop } from "../easy/input";
import type EditorPlusPlugin from "../main";
import type { ToolItem } from "../settings/data";
import { AddToolModal } from "./AddToolModal";
import { activeTokensAt, isCommandActive, runCommand } from "./commands";
import { IconModal } from "./IconModal";
import { CommandTool, GroupTool, removeAt } from "./model";
import { describeTool, renderToolbar } from "./render";

const TOOLTIP_DELAY_MS = 500;
const HIDDEN_CLASS = "ep-overflow-hidden";

// 열린 Markdown 탭과 캔버스 탭마다 위 고정 툴바를 하나씩 붙이고 뗀다 (UI 문서 08쪽).
export class TopToolbars {
	private bars = new Map<ItemView, TopToolbar>();
	private canvasRefresh: number | null = null;

	constructor(private plugin: EditorPlusPlugin) {}

	load(): void {
		const { plugin } = this;
		plugin.app.workspace.onLayoutReady(() => this.sync());
		// 탭을 열고 닫거나 다른 보기로 바꾸면 layout-change가 온다.
		plugin.registerEvent(plugin.app.workspace.on("layout-change", () => this.sync()));
		plugin.registerEvent(plugin.app.workspace.on("active-leaf-change", () => this.sync()));
		plugin.register(
			plugin.onToolbarsChange((toolbarId, flashIndex) => {
				if (toolbarId !== "top") return;
				this.sync();
				for (const bar of this.bars.values()) bar.render(flashIndex);
			}),
		);
		// 커서가 움직이거나 글이 바뀌면 그 편집기 툴바의 켜짐 상태만 다시 본다.
		plugin.registerEditorExtension(
			EditorView.updateListener.of((update) => {
				if (update.selectionSet || update.docChanged) this.barOf(update.view)?.updateActive();
			}),
		);
		plugin.registerEditorExtension(this.canvasWatcher());
		plugin.register(() => this.detachAll());
	}

	// 캔버스에는 카드 편집을 시작하고 끝낼 때 오는 이벤트가 없다. 카드 편집기가 생기고 없어지고 초점이 바뀌는 것으로 안다.
	private canvasWatcher() {
		const refresh = () => this.refreshCanvasSoon();
		return ViewPlugin.define(() => {
			refresh();
			return {
				update: (update) => {
					if (update.focusChanged || update.selectionSet || update.docChanged) refresh();
				},
				destroy: refresh,
			};
		});
	}

	// Obsidian이 활성 편집기를 바꾼 뒤에 보려고 한 박자 늦춘다.
	private refreshCanvasSoon(): void {
		if (this.canvasRefresh !== null) return;
		this.canvasRefresh = window.setTimeout(() => {
			this.canvasRefresh = null;
			for (const [view, bar] of this.bars) if (isCanvas(view)) bar.updateActive();
		}, 0);
	}

	private sync(): void {
		const views = new Set<ItemView>();
		const enabled = this.plugin.settings.toolbarEnabled.top;
		this.plugin.app.workspace.iterateAllLeaves((leaf) => {
			if (enabled && leaf.view instanceof ItemView && hasTopToolbar(leaf.view)) views.add(leaf.view);
		});
		for (const [view, bar] of this.bars) {
			if (!views.has(view)) {
				bar.detach();
				this.bars.delete(view);
			}
		}
		for (const view of views) {
			if (!this.bars.has(view)) this.bars.set(view, new TopToolbar(this.plugin, view));
		}
	}

	private barOf(editorView: EditorView): TopToolbar | undefined {
		for (const [view, bar] of this.bars) if (view instanceof MarkdownView && cmOf(view.editor) === editorView) return bar;
		return undefined;
	}

	private detachAll(): void {
		if (this.canvasRefresh !== null) window.clearTimeout(this.canvasRefresh);
		for (const bar of this.bars.values()) bar.detach();
		this.bars.clear();
	}
}

// editor.cm은 공개 API가 아니다. CM6 편집기를 꺼내는 곳을 여기 한 곳에 둔다.
function cmOf(editor: Editor): EditorView | undefined {
	return (editor as unknown as { cm?: EditorView }).cm;
}

function isCanvas(view: ItemView): boolean {
	return view.getViewType() === "canvas";
}

// 아직 안 불러온 탭(deferred)은 캔버스라고 답해도 내용이 없다. 불러오면 layout-change가 다시 온다.
function hasTopToolbar(view: ItemView): boolean {
	return view instanceof MarkdownView || (isCanvas(view) && !view.leaf.isDeferred);
}

class TopToolbar {
	private el: HTMLElement;
	private itemsEl: HTMLElement;
	private plusButton: HTMLElement;
	private moreButton: HTMLElement;
	private resizeObserver: ResizeObserver;
	// 넘쳐서 ⋯ 안으로 들어간 맨 위 목록 번호
	private hiddenIndexes: number[] = [];

	constructor(private plugin: EditorPlusPlugin, private view: ItemView) {
		this.el = createDiv({ cls: "ep-top-toolbar" });
		view.containerEl.insertBefore(this.el, view.contentEl);
		// 버튼을 눌러도 편집기의 커서·선택이 그대로 남게 초점을 뺏지 않는다.
		this.el.addEventListener("mousedown", (evt) => evt.preventDefault());

		this.itemsEl = this.el.createDiv();
		const tail = this.el.createDiv({ cls: "ep-toolbar ep-top-tail" });
		this.plusButton = makeButton(tail, "plus", "도구 추가", () => this.openAddTool());
		this.plusButton.addClass("ep-top-plus");
		this.moreButton = makeButton(tail, "more-horizontal", "더 보기", (evt) => this.showOverflowMenu(evt));

		this.resizeObserver = new ResizeObserver(() => this.layout());
		this.resizeObserver.observe(this.el);
		this.render();
	}

	private get items(): ToolItem[] {
		return this.plugin.settings.toolbars.top;
	}

	// 이 툴바가 글을 고칠 편집기. 캔버스에서는 지금 편집 중인 카드의 것이고, 없으면 null.
	private get editor(): Editor | null {
		if (this.view instanceof MarkdownView) return this.view.editor;
		const editor = this.plugin.app.workspace.activeEditor?.editor;
		const cm = editor && cmOf(editor);
		return editor && cm && this.view.contentEl.contains(frameInTop(cm)) ? editor : null;
	}

	private get cm(): EditorView | undefined {
		return this.editor ? cmOf(this.editor) : undefined;
	}

	render(flashIndex?: number): void {
		renderToolbar(this.itemsEl, this.plugin.app, this.items, { onRun: (item) => this.run(item), flashIndex });
		// renderToolbar는 항목 하나에 요소 하나를 그리므로 자식 번호가 곧 목록 번호다.
		Array.from(this.itemsEl.children).forEach((child, index) => {
			child.addEventListener("contextmenu", (evt) => this.showItemMenu(evt as MouseEvent, index));
		});
		this.updateActive();
		this.layout();
	}

	updateActive(): void {
		const cm = this.cm;
		this.itemsEl.toggleClass("is-idle", !cm);
		const tokens = cm ? activeTokensAt(cm.state) : new Set<string>();
		this.items.forEach((item, index) => {
			const active = item.type === "command" && isCommandActive(item.commandId, tokens);
			this.itemsEl.children[index]?.toggleClass("is-active", active);
		});
	}

	detach(): void {
		this.resizeObserver.disconnect();
		this.el.remove();
	}

	private run(item: CommandTool): void {
		const editor = this.editor;
		if (!editor) return;
		// 명령은 활성 탭의 편집기에 적용되므로, 누른 툴바의 탭을 먼저 활성으로 만든다. 편집 중인 카드는 이미 활성이다.
		if (this.view instanceof MarkdownView) this.plugin.app.workspace.setActiveLeaf(this.view.leaf, { focus: false });
		runCommand(this.plugin.app, item.commandId);
		editor.focus();
		this.updateActive();
	}

	// 오른쪽 끝 버튼부터 ⋯ 안으로 넣는다. + 는 넘치면 ⋯ 메뉴 맨 아래로 간다.
	private layout(): void {
		const children = Array.from(this.itemsEl.children) as HTMLElement[];
		for (const child of children) child.removeClass(HIDDEN_CLASS);
		this.plusButton.removeClass(HIDDEN_CLASS);
		this.moreButton.addClass(HIDDEN_CLASS);
		this.hiddenIndexes = [];
		// 읽기 모드라 숨겨진 동안은 폭이 0이다. 편집 모드로 돌아오면 ResizeObserver가 다시 부른다.
		if (this.el.clientWidth === 0 || !this.overflows()) return;

		this.plusButton.addClass(HIDDEN_CLASS);
		this.moreButton.removeClass(HIDDEN_CLASS);
		for (let i = children.length - 1; i >= 0 && this.overflows(); i--) {
			children[i].addClass(HIDDEN_CLASS);
			this.hiddenIndexes.unshift(i);
		}
	}

	private overflows(): boolean {
		const style = getComputedStyle(this.el);
		const available = this.el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
		const tail = this.plusButton.parentElement as HTMLElement;
		return this.itemsEl.offsetWidth + tail.offsetWidth > available;
	}

	private showOverflowMenu(evt: MouseEvent): void {
		const menu = new Menu();
		for (const index of this.hiddenIndexes) {
			const item = this.items[index];
			if (!item || item.type === "separator") continue;
			const look = describeTool(this.plugin.app, item);
			menu.addItem((m) => {
				m.setIcon(look.icon).setTitle(look.name).setDisabled(!this.editor);
				if (item.type === "command") m.setChecked(this.isActive(item)).onClick(() => this.run(item));
				else m.onClick(() => this.showGroupMenu(item, evt));
			});
		}
		menu.addSeparator();
		menu.addItem((m) => m.setIcon("plus").setTitle("도구 추가").onClick(() => this.openAddTool()));
		menu.showAtMouseEvent(evt);
	}

	private isActive(item: CommandTool): boolean {
		const cm = this.cm;
		return !!cm && isCommandActive(item.commandId, activeTokensAt(cm.state));
	}

	private showGroupMenu(group: GroupTool, evt: MouseEvent): void {
		const menu = new Menu();
		for (const child of group.items) {
			if (child.type !== "command") continue;
			const look = describeTool(this.plugin.app, child);
			menu.addItem((m) => m.setIcon(look.icon).setTitle(look.name).onClick(() => this.run(child)));
		}
		if (group.items.length === 0) menu.addItem((m) => m.setTitle("빈 묶음").setDisabled(true));
		menu.showAtMouseEvent(evt);
	}

	// 버튼 오른쪽 클릭 메뉴 (UI 문서 08쪽 "동작")
	private showItemMenu(evt: MouseEvent, index: number): void {
		const item = this.items[index];
		if (!item) return;
		evt.preventDefault();
		const menu = new Menu();
		if (item.type !== "separator") {
			menu.addItem((m) => m.setIcon("pencil").setTitle("아이콘·이름 바꾸기").onClick(() => this.editItem(item)));
		}
		menu.addItem((m) =>
			m.setIcon("x").setTitle("툴바에서 빼기").onClick(() => {
				if (removeAt(this.items, [index])) this.plugin.toolbarsChanged("top");
			}),
		);
		menu.addItem((m) => m.setIcon("settings").setTitle("툴바 설정 열기").onClick(() => this.plugin.openSettings("toolbar")));
		menu.showAtMouseEvent(evt);
	}

	private editItem(item: Exclude<ToolItem, { type: "separator" }>): void {
		const look = describeTool(this.plugin.app, item);
		new IconModal(this.plugin, { title: "아이콘 · 이름", icon: look.icon, name: look.name, confirmText: "저장" }, (choice) => {
			item.icon = choice.icon;
			item.name = choice.name;
			this.plugin.toolbarsChanged("top");
		}).open();
	}

	private openAddTool(): void {
		new AddToolModal(this.plugin.app, this.plugin, "top").open();
	}
}

function makeButton(parent: HTMLElement, icon: string, label: string, onClick: (evt: MouseEvent) => void): HTMLElement {
	const button = parent.createEl("button", { cls: "ep-tb-button clickable-icon", attr: { "aria-label": label } });
	setIcon(button.createSpan({ cls: "ep-tb-icon" }), icon);
	setTooltip(button, label, { delay: TOOLTIP_DELAY_MS });
	button.addEventListener("click", onClick);
	return button;
}
