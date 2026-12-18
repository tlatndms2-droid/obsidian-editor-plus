import { App, FuzzyMatch, FuzzySuggestModal, Notice, setIcon } from "obsidian";
import type EditorPlusPlugin from "../main";
import { CommandInfo, listCommands } from "./commands";
import { IconModal } from "./IconModal";
import { commandIdsIn, TOOLBAR_LABELS, ToolbarId } from "./model";

// 설정의 "도구 추가"와 툴바 끝 + 가 함께 여는 명령 검색 창 (UI 문서 06쪽 1번)
export class AddToolModal extends FuzzySuggestModal<CommandInfo> {
	private added: Set<string>;

	constructor(app: App, private plugin: EditorPlusPlugin, private toolbarId: ToolbarId) {
		super(app);
		this.added = commandIdsIn(plugin.settings.toolbars[toolbarId]);
		this.setPlaceholder("명령 이름으로 찾기");
		this.setInstructions([
			{ command: "↑↓", purpose: "이동" },
			{ command: "↵", purpose: "넣기" },
			{ command: "esc", purpose: "닫기" },
		]);
	}

	onOpen(): void {
		super.onOpen();
		this.modalEl.addClass("ep-add-modal");
		const title = createDiv({ cls: "ep-add-title", text: `도구 추가 · ${TOOLBAR_LABELS[this.toolbarId]}` });
		this.modalEl.prepend(title);
	}

	getItems(): CommandInfo[] {
		return listCommands(this.app);
	}

	// 한글 이름·영어 id·출처 어느 것으로도 찾을 수 있게 모두 넣는다.
	getItemText(item: CommandInfo): string {
		return `${item.name} ${item.source} ${item.id}`;
	}

	renderSuggestion(match: FuzzyMatch<CommandInfo>, el: HTMLElement): void {
		const item = match.item;
		el.addClass("ep-add-item");
		const icon = el.createSpan({ cls: "ep-add-icon" });
		if (item.icon) setIcon(icon, item.icon);
		el.createSpan({ cls: "ep-add-name", text: item.name });
		el.createSpan({ cls: "ep-add-source", text: item.source });
		const check = el.createSpan({ cls: "ep-add-check" });
		if (this.added.has(item.id)) setIcon(check, "check");
	}

	onChooseItem(item: CommandInfo): void {
		if (this.added.has(item.id)) {
			new Notice("이미 있어요");
			return;
		}
		if (item.icon) {
			this.plugin.addTool(this.toolbarId, { type: "command", commandId: item.id });
			return;
		}
		new IconModal(
			this.app,
			{ title: "아이콘 · 이름", subtitle: `${item.name} 넣기`, name: item.name, confirmText: "넣기" },
			(choice) => this.plugin.addTool(this.toolbarId, { type: "command", commandId: item.id, icon: choice.icon, name: choice.name }),
		).open();
	}
}
