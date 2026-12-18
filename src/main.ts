import { Notice, Plugin } from "obsidian";
import { createDefaultSettings, createSaveRequester, mergeWithDefaults, Settings } from "./settings/data";
import { EditorPlusSettingTab, SettingTabId } from "./settings/SettingTab";
import { applyViewVars, clearViewVars } from "./view/cssVars";

// app.setting은 공개 API가 아니어서 타입이 없다. 쓰는 곳을 이 파일 한 곳에 모은다.
interface SettingWindow {
	open(): void;
	openTabById(id: string): unknown;
}

export default class EditorPlusPlugin extends Plugin {
	settings!: Settings;
	requestSave!: () => void;
	private settingTab!: EditorPlusSettingTab;
	// 보기 설정을 입힐 창들. 설정 창과 떼어 낸 창은 body가 따로라 각각 입혀야 한다.
	private viewDocuments = new Set<Document>();

	async onload(): Promise<void> {
		await this.loadSettings();
		this.requestSave = createSaveRequester(() => this.saveSettings());

		this.addViewDocument(document);
		this.registerEvent(this.app.workspace.on("window-open", (_win, win) => this.addViewDocument(win.document)));
		this.registerEvent(this.app.workspace.on("window-close", (_win, win) => this.viewDocuments.delete(win.document)));

		this.settingTab = new EditorPlusSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);

		this.addCommand({
			id: "open-view-settings",
			name: "보기 설정 열기",
			callback: () => this.openSettings("view"),
		});
		this.addCommand({
			id: "open-toolbar-settings",
			name: "툴바 설정 열기",
			callback: () => this.openSettings("toolbar"),
		});
	}

	onunload(): void {
		for (const doc of this.viewDocuments) clearViewVars(doc.body);
		this.viewDocuments.clear();
	}

	addViewDocument(doc: Document): void {
		this.viewDocuments.add(doc);
		applyViewVars(this.settings.view, doc.body);
	}

	// 값이 바뀔 때마다 CSS 변수만 바꾼다. 노트를 다시 그리지 않아 끄는 동안에도 가볍다.
	applyView(): void {
		for (const doc of this.viewDocuments) applyViewVars(this.settings.view, doc.body);
	}

	async loadSettings(): Promise<void> {
		this.settings = mergeWithDefaults(createDefaultSettings(), await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	openSettings(tab: SettingTabId): void {
		const setting = (this.app as unknown as { setting?: SettingWindow }).setting;
		if (!setting || typeof setting.open !== "function" || typeof setting.openTabById !== "function") {
			new Notice("editor-plus: 설정 창을 열 수 없어요. 설정 › editor-plus에서 직접 열어 주세요.");
			return;
		}
		this.settingTab.selectTab(tab);
		setting.open();
		setting.openTabById(this.manifest.id);
	}
}
