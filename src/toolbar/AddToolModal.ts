import { App, Modal, prepareFuzzySearch, setIcon } from "obsidian";
import type EditorPlusPlugin from "../main";
import type { ToolItem } from "../settings/data";
import { CommandInfo, findCommand, listCommands } from "./commands";
import { IconModal } from "./IconModal";
import { commandIdsIn, removeCommand, TOOLBAR_LABELS, ToolbarId } from "./model";
import { renderToolbar } from "./render";
import { WRITING_TOOL_GROUPS, WritingTool } from "./writingTools";

type TabId = "tools" | "commands";
const TABS: { id: TabId; label: string }[] = [
	{ id: "tools", label: "작성 도구" },
	{ id: "commands", label: "명령어" },
];

// 설정의 "도구 추가"와 툴바 끝 + 가 함께 여는 창 (PLAN.md 10단계).
// 누르면 툴바에 넣고, 다시 누르면 뺀다. 여러 개를 이어서 고르도록 창은 닫지 않는다.
export class AddToolModal extends Modal {
	private tab: TabId = "tools";
	private query = "";
	// ↑↓로 고른 도구
	private selectedId: string | null = null;
	private previewEl!: HTMLElement;
	private tabsEl!: HTMLElement;
	private searchEl!: HTMLInputElement;
	private listEl!: HTMLElement;
	private commands: CommandInfo[] = [];
	private offToolbarsChange: (() => void) | null = null;

	constructor(app: App, private plugin: EditorPlusPlugin, private toolbarId: ToolbarId) {
		super(app);
	}

	onOpen(): void {
		this.modalEl.addClass("ep-add-modal");
		this.setTitle(`도구 추가 · ${TOOLBAR_LABELS[this.toolbarId]}`);
		this.commands = listCommands(this.app);

		const { contentEl } = this;
		const now = contentEl.createDiv({ cls: "ep-add-now" });
		now.createSpan({ text: "지금 모습" });
		this.previewEl = now.createDiv({ attr: { inert: "" } });
		this.tabsEl = contentEl.createDiv({ cls: "editor-plus-tabs" });
		this.searchEl = contentEl.createEl("input", { cls: "ep-add-search", attr: { type: "text", placeholder: "이름으로 찾기" } });
		this.searchEl.addEventListener("input", () => {
			this.query = this.searchEl.value.trim();
			this.selectedId = null;
			this.renderList();
			this.listEl.scrollTop = 0;
		});
		this.searchEl.addEventListener("keydown", (evt) => this.onKeyDown(evt));
		this.listEl = contentEl.createDiv({ cls: "ep-add-list" });
		const help = contentEl.createDiv({ cls: "ep-add-help" });
		for (const text of ["↑↓ 이동", "↵ 넣기, 빼기", "esc 닫기"]) help.createSpan({ text });

		this.offToolbarsChange = this.plugin.onToolbarsChange((toolbarId) => {
			if (toolbarId === this.toolbarId) this.render();
		});
		this.render();
		this.searchEl.focus();
	}

	onClose(): void {
		this.offToolbarsChange?.();
		this.contentEl.empty();
	}

	private get items(): ToolItem[] {
		return this.plugin.settings.toolbars[this.toolbarId];
	}

	private render(): void {
		renderToolbar(this.previewEl, this.app, this.items, { onRun: () => undefined });
		this.tabsEl.empty();
		for (const tab of TABS) {
			const button = this.tabsEl.createEl("button", { cls: "editor-plus-tab", text: tab.label, attr: { "data-tab": tab.id } });
			button.toggleClass("is-active", tab.id === this.tab);
			button.addEventListener("click", () => this.showTab(tab.id));
		}
		const scrollTop = this.listEl.scrollTop;
		this.renderList();
		this.listEl.scrollTop = scrollTop;
	}

	private showTab(tab: TabId): void {
		this.tab = tab;
		this.selectedId = null;
		this.render();
		this.listEl.scrollTop = 0;
		this.searchEl.focus();
	}

	// ───── 목록 ─────

	private renderList(): void {
		this.listEl.empty();
		const added = commandIdsIn(this.items);
		const groups = this.matchingGroups();
		const commands = this.matchingCommands();
		if (this.tab === "tools") {
			if (groups.length === 0) this.renderEmpty(commands.length > 0, "commands");
			for (const group of groups) {
				this.listEl.createDiv({ cls: "ep-add-group", text: group.name });
				const grid = this.listEl.createDiv({ cls: "ep-add-tiles" });
				for (const tool of group.tools) this.renderTile(grid, tool, added.has(tool.commandId));
			}
		} else {
			if (commands.length === 0) this.renderEmpty(groups.length > 0, "tools");
			for (const command of commands) this.renderRow(command, added.has(command.id));
		}
		this.markSelected();
	}

	// 짧은 이름과 원래 명령 이름 어느 쪽으로도 찾는다. 없는 명령(꺼진 플러그인)의 도구는 뺀다.
	private matchingGroups(): { name: string; tools: WritingTool[] }[] {
		const query = this.query.toLowerCase();
		return WRITING_TOOL_GROUPS.map((group) => ({
			name: group.name,
			tools: group.tools.filter((tool) => {
				const command = findCommand(this.app, tool.commandId);
				return command !== undefined && `${tool.name} ${command.name}`.toLowerCase().includes(query);
			}),
		})).filter((group) => group.tools.length > 0);
	}

	private matchingCommands(): CommandInfo[] {
		if (!this.query) return this.commands;
		const search = prepareFuzzySearch(this.query);
		return this.commands
			.map((command) => ({ command, match: search(`${command.name} ${command.source} ${command.id}`) }))
			.filter((found) => found.match !== null)
			.sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0))
			.map((found) => found.command);
	}

	private renderEmpty(otherTabHasMatch: boolean, otherTab: TabId): void {
		const empty = this.listEl.createDiv({ cls: "ep-add-empty" });
		if (!otherTabHasMatch) {
			empty.setText(`"${this.query}"에 맞는 도구가 없어요.`);
			return;
		}
		const [here, there] = otherTab === "commands" ? ["작성 도구", "명령어"] : ["명령어", "작성 도구"];
		empty.createDiv({ text: `${here}에는 없어요.` });
		empty.createEl("button", { text: `${there}에서 보기` }).addEventListener("click", () => this.showTab(otherTab));
	}

	private renderTile(grid: HTMLElement, tool: WritingTool, isAdded: boolean): void {
		const tile = grid.createEl("button", { cls: "ep-add-tile", attr: { "data-command-id": tool.commandId } });
		setIcon(tile.createSpan({ cls: "ep-add-icon" }), tool.icon);
		tile.createSpan({ text: tool.name });
		this.finishItem(tile, isAdded, () => this.add(tool.commandId, tool.icon, tool.name));
	}

	private renderRow(command: CommandInfo, isAdded: boolean): void {
		const row = this.listEl.createEl("button", { cls: "ep-add-row", attr: { "data-command-id": command.id } });
		const icon = row.createSpan({ cls: "ep-add-icon" });
		if (command.icon) setIcon(icon, command.icon);
		row.createSpan({ cls: "ep-add-name", text: command.name });
		row.createSpan({ cls: "ep-add-source", text: command.source });
		this.finishItem(row, isAdded, () => this.addCommand(command));
	}

	private finishItem(el: HTMLElement, isAdded: boolean, add: () => void): void {
		const commandId = el.dataset.commandId ?? "";
		el.toggleClass("is-added", isAdded);
		el.setAttr("aria-pressed", String(isAdded));
		const check = el.createSpan({ cls: "ep-add-check" });
		if (isAdded) setIcon(check, "check");
		// 찾기 칸에서 초점을 빼앗지 않아, 누른 뒤에도 바로 이어서 찾을 수 있다.
		el.addEventListener("mousedown", (evt) => evt.preventDefault());
		el.addEventListener("click", () => {
			this.selectedId = commandId;
			if (removeCommand(this.items, commandId)) this.plugin.toolbarsChanged(this.toolbarId);
			else add();
		});
	}

	private add(commandId: string, icon?: string, name?: string): void {
		this.plugin.addTool(this.toolbarId, { type: "command", commandId, icon, name });
	}

	private addCommand(command: CommandInfo): void {
		if (command.icon) {
			this.add(command.id);
			return;
		}
		new IconModal(
			this.plugin,
			{ title: "아이콘 · 이름", subtitle: `${command.name} 넣기`, name: command.name, confirmText: "넣기" },
			(choice) => this.add(command.id, choice.icon, choice.name),
		).open();
	}

	// ───── 키보드 ─────

	private onKeyDown(evt: KeyboardEvent): void {
		if (evt.isComposing) return;
		const els = this.itemEls();
		const index = els.findIndex((el) => el.dataset.commandId === this.selectedId);
		if (evt.key === "Enter") {
			evt.preventDefault();
			els[index]?.click();
			return;
		}
		if (evt.key !== "ArrowDown" && evt.key !== "ArrowUp") return;
		evt.preventDefault();
		const next = index < 0 ? els[0] : els[index + (evt.key === "ArrowDown" ? 1 : -1)];
		if (!next) return;
		this.selectedId = next.dataset.commandId ?? null;
		this.markSelected();
		next.scrollIntoView({ block: "nearest" });
	}

	private itemEls(): HTMLElement[] {
		return Array.from(this.listEl.querySelectorAll<HTMLElement>("[data-command-id]"));
	}

	private markSelected(): void {
		for (const el of this.itemEls()) el.toggleClass("is-selected", el.dataset.commandId === this.selectedId);
	}
}
