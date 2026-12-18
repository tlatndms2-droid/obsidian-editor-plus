import { App, PluginSettingTab } from "obsidian";
import type EditorPlusPlugin from "../main";

export type SettingTabId = "view" | "toolbar" | "color";

const TABS: { id: SettingTabId; label: string }[] = [
	{ id: "view", label: "보기 설정" },
	{ id: "toolbar", label: "툴바" },
	{ id: "color", label: "색" },
];

export class EditorPlusSettingTab extends PluginSettingTab {
	private activeTab: SettingTabId = "view";

	constructor(app: App, private plugin: EditorPlusPlugin) {
		super(app, plugin);
	}

	// 명령으로 열 때 어느 탭을 보일지 정한다. display() 전에 불러야 한다.
	selectTab(tab: SettingTabId): void {
		this.activeTab = tab;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass("editor-plus-settings");

		const tabBar = containerEl.createDiv({ cls: "editor-plus-tabs" });
		const body = containerEl.createDiv({ cls: "editor-plus-tab-body" });

		for (const tab of TABS) {
			const button = tabBar.createEl("button", {
				cls: "editor-plus-tab",
				text: tab.label,
				attr: { "data-tab": tab.id },
			});
			button.toggleClass("is-active", tab.id === this.activeTab);
			button.addEventListener("click", () => {
				this.activeTab = tab.id;
				this.display();
			});
		}

		this.renderTabBody(body);
	}

	// 각 탭 내용은 1·2·5단계에서 채운다. 지금은 빈 화면.
	private renderTabBody(body: HTMLElement): void {
		body.setAttr("data-tab", this.activeTab);
	}
}
