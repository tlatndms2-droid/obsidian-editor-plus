import { MarkdownView, Notice, Plugin } from "obsidian";
import { createDefaultSettings, createSaveRequester, mergeWithDefaults, SavedIcon, Settings, ToolItem } from "./settings/data";
import { EditorPlusSettingTab, SettingTabId } from "./settings/SettingTab";
import { ColorTools } from "./tools/color";
import { applyViewVars, clearViewVars } from "./view/cssVars";
import type { ToolbarId } from "./toolbar/model";
import { outlinerExtension } from "./tools/outliner";
import { registerAlign } from "./tools/align";
import { registerListCycle } from "./tools/listCycle";
import { registerNumberStyle } from "./tools/numberStyle";
import { TopToolbars } from "./toolbar/TopToolbar";
import { registerDragToolbar } from "./toolbar/DragToolbar";
import { applyEasyMarkdownLook, clearEasyMarkdownLook, registerEasyMarkdown } from "./easy/easyMarkdown";
import { refreshLivePreview } from "./easy/live";
import { registerIcons, unregisterIcons } from "./icons/myIcons";

export type ToolbarListener = (toolbarId: ToolbarId, flashIndex?: number) => void;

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
	// 툴바 구성이 바뀌면 설정 탭과 두 툴바가 다시 그린다.
	private toolbarListeners = new Set<ToolbarListener>();
	colorTools = new ColorTools(this);

	async onload(): Promise<void> {
		await this.loadSettings();
		this.requestSave = createSaveRequester(() => this.saveSettings());
		// 툴바는 그릴 때 아이콘을 읽으므로 그보다 먼저 등록한다.
		registerIcons(this.settings.icons);

		this.addViewDocument(document);
		this.registerEvent(this.app.workspace.on("window-open", (_win, win) => this.addViewDocument(win.document)));
		this.registerEvent(this.app.workspace.on("window-close", (_win, win) => this.viewDocuments.delete(win.document)));

		// vault.getConfig는 공개 API가 아니어서 타입이 없다. 목록 들여쓰기 단위(탭/띄어쓰기)를 읽는 데만 쓴다.
		const vault = this.app.vault as unknown as { getConfig?: (key: string) => unknown };
		this.registerEditorExtension(outlinerExtension((key) => vault.getConfig?.(key)));
		this.colorTools.load();
		registerEasyMarkdown(this);

		this.settingTab = new EditorPlusSettingTab(this.app, this);
		this.addSettingTab(this.settingTab);
		// 툴바는 처음 그릴 때 명령 아이콘을 읽으므로, 툴바에 들어갈 수 있는 명령을 먼저 등록한다.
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
		registerAlign(this);
		registerNumberStyle(this);
		registerListCycle(this);
		registerDragToolbar(this);

		new TopToolbars(this).load();
	}

	onunload(): void {
		this.colorTools.unload();
		unregisterIcons(this.settings.icons);
		for (const doc of this.viewDocuments) {
			clearViewVars(doc.body);
			this.colorTools.clearBarColors(doc.body);
			clearEasyMarkdownLook(doc.body);
		}
		this.viewDocuments.clear();
	}

	addViewDocument(doc: Document): void {
		this.viewDocuments.add(doc);
		applyViewVars(this.settings.view, doc.body);
		this.colorTools.applyBarColors(doc.body);
		applyEasyMarkdownLook(this.settings, doc.body);
	}

	// 색 목록이나 마지막 색이 바뀌면 저장하고 색 버튼 막대를 새 색으로.
	colorsChanged(): void {
		this.requestSave();
		for (const doc of this.viewDocuments) this.colorTools.applyBarColors(doc.body);
	}

	// Easy Markdown 모양이 바뀌면 저장하고 창마다 다시 입힌다.
	easyMarkdownChanged(): void {
		this.requestSave();
		for (const doc of this.viewDocuments) applyEasyMarkdownLook(this.settings, doc.body);
	}

	// 기능을 켜고 끄면 열린 노트를 다시 그린다.
	easyFeaturesChanged(): void {
		this.requestSave();
		refreshLivePreview();
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (leaf.view instanceof MarkdownView) leaf.view.previewMode.rerender(true);
		});
	}

	// 값이 바뀔 때마다 CSS 변수만 바꾼다. 노트를 다시 그리지 않아 끄는 동안에도 가볍다.
	applyView(): void {
		for (const doc of this.viewDocuments) applyViewVars(this.settings.view, doc.body);
	}

	onToolbarsChange(listener: ToolbarListener): () => void {
		this.toolbarListeners.add(listener);
		return () => this.toolbarListeners.delete(listener);
	}

	toolbarsChanged(toolbarId: ToolbarId, flashIndex?: number): void {
		this.requestSave();
		for (const listener of this.toolbarListeners) listener(toolbarId, flashIndex);
	}

	// 도구는 툴바 끝에 넣고, 새 버튼을 깜빡이게 한다.
	addTool(toolbarId: ToolbarId, item: ToolItem): void {
		const list = this.settings.toolbars[toolbarId];
		list.push(item);
		this.toolbarsChanged(toolbarId, list.length - 1);
	}

	// 온라인에서 고른 아이콘을 저장하고, 다시 켜지 않아도 쓸 수 있게 바로 등록한다.
	receiveIcon(icon: SavedIcon): void {
		if (this.settings.icons.some((saved) => saved.id === icon.id)) return;
		this.settings.icons.push(icon);
		registerIcons([icon]);
		this.requestSave();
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
