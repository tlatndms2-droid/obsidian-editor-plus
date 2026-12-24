import { EditorView } from "@codemirror/view";
import { MarkdownView, Menu, setIcon, setTooltip } from "obsidian";
import type EditorPlusPlugin from "../main";
import type { ToolItem } from "../settings/data";
import { AddToolModal } from "./AddToolModal";
import { activeTokensAt, isCommandActive, runCommand } from "./commands";
import { IconModal } from "./IconModal";
import { CommandTool, GroupTool, removeAt } from "./model";
import { describeTool, renderToolbar } from "./render";

const TOOLTIP_DELAY_MS = 500;
const HIDDEN_CLASS = "ep-overflow-hidden";

// 열린 Markdown 탭마다 위 고정 툴바를 하나씩 붙이고 뗀다 (UI 문서 08쪽).
export class TopToolbars {
	private bars = new Map<MarkdownView, TopToolbar>();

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
		plugin.register(() => this.detachAll());
	}

	private sync(): void {
		const views = new Set<MarkdownView>();
		const enabled = this.plugin.settings.toolbarEnabled.top;
		this.plugin.app.workspace.iterateAllLeaves((leaf) => {
			if (enabled && leaf.view instanceof MarkdownView) views.add(leaf.view);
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
		for (const [view, bar] of this.bars) if (editorOf(view) === editorView) return bar;
		return undefined;
	}

	private detachAll(): void {
		for (const bar of this.bars.values()) bar.detach();
		this.bars.clear();
	}
}

// view.editor.cm은 공개 API가 아니다. CM6 편집기를 꺼내는 곳을 여기 한 곳에 둔다.
function editorOf(view: MarkdownView): EditorView | undefined {
	return (view.editor as unknown as { cm?: EditorView }).cm;
}

class TopToolbar {
	private el: HTMLElement;
	private itemsEl: HTMLElement;
	private plusButton: HTMLElement;
	private moreButton: HTMLElement;
	private resizeObserver: ResizeObserver;
	// 넘쳐서 ⋯ 안으로 들어간 맨 위 목록 번호
	private hiddenIndexes: number[] = [];

	constructor(private plugin: EditorPlusPlugin, private view: MarkdownView) {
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
		const editor = editorOf(this.view);
		if (!editor) return;
		const tokens = activeTokensAt(editor.state);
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
		// 명령은 활성 탭의 편집기에 적용되므로, 누른 툴바의 탭을 먼저 활성으로 만든다.
		this.plugin.app.workspace.setActiveLeaf(this.view.leaf, { focus: false });
		runCommand(this.plugin.app, item.commandId);
		this.view.editor.focus();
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
				m.setIcon(look.icon).setTitle(look.name);
				if (item.type === "command") m.setChecked(this.isActive(item)).onClick(() => this.run(item));
				else m.onClick(() => this.showGroupMenu(item, evt));
			});
		}
		menu.addSeparator();
		menu.addItem((m) => m.setIcon("plus").setTitle("도구 추가").onClick(() => this.openAddTool()));
		menu.showAtMouseEvent(evt);
	}

	private isActive(item: CommandTool): boolean {
		const editor = editorOf(this.view);
		return !!editor && isCommandActive(item.commandId, activeTokensAt(editor.state));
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
