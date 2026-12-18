import { App, PluginSettingTab } from "obsidian";
import type EditorPlusPlugin from "../main";
import { renderColorTab } from "./ColorTab";
import { createToolbarTabState, renderToolbarTab } from "./ToolbarTab";
import { renderViewTab } from "./ViewTab";

export type SettingTabId = "view" | "toolbar" | "color";

const TABS: { id: SettingTabId; label: string }[] = [
	{ id: "view", label: "보기 설정" },
	{ id: "toolbar", label: "툴바" },
	{ id: "color", label: "색" },
];

export class EditorPlusSettingTab extends PluginSettingTab {
	private activeTab: SettingTabId = "view";
	private toolbarState = createToolbarTabState();
	private unsubscribeToolbars: (() => void) | null = null;

	constructor(app: App, private plugin: EditorPlusPlugin) {
		super(app, plugin);
	}

	// 명령으로 열 때 어느 탭을 보일지 정한다. display() 전에 불러야 한다.
	selectTab(tab: SettingTabId): void {
		this.activeTab = tab;
	}

	display(flashIndex?: number): void {
		const { containerEl } = this;
		// 툴바 목록을 고칠 때마다 다시 그리므로, 보던 자리를 잃지 않게 스크롤을 남긴다.
		const scrollTop = containerEl.scrollTop;
		containerEl.empty();
		containerEl.addClass("editor-plus-settings");
		// 설정 창은 따로 뜬 창일 수 있어서, 그 창에도 보기 설정을 입혀 미리보기가 같은 값으로 보이게 한다.
		this.plugin.addViewDocument(containerEl.ownerDocument);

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

		this.renderTabBody(body, flashIndex);
		containerEl.scrollTop = scrollTop;

		if (!this.unsubscribeToolbars) {
			this.unsubscribeToolbars = this.plugin.onToolbarsChange((toolbarId, flash) => {
				if (this.activeTab === "toolbar" && toolbarId === this.toolbarState.toolbar) this.display(flash);
			});
		}
	}

	hide(): void {
		this.unsubscribeToolbars?.();
		this.unsubscribeToolbars = null;
	}

	private renderTabBody(body: HTMLElement, flashIndex?: number): void {
		body.setAttr("data-tab", this.activeTab);
		if (this.activeTab === "view") renderViewTab(body, this.plugin, () => this.display());
		if (this.activeTab === "toolbar") renderToolbarTab(body, this.plugin, this.toolbarState, () => this.display(), flashIndex);
		if (this.activeTab === "color") renderColorTab(body, this.plugin, () => this.display());
	}
}
