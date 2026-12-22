import { setIcon, Setting } from "obsidian";
import { EASY_FEATURES, EasyFeature, FeatureId } from "../easy/features";
import { markClass } from "../easy/live";
import { MARK_DELIMITER, MarkKind, WidgetNode } from "../easy/syntax";
import { renderWidget } from "../easy/widgetView";
import type EditorPlusPlugin from "../main";
import { DEFAULT_PROGRESS_COLOR } from "./data";
import { hotkeyConflicts, hotkeyManagerOf, hotkeysOf, hotkeyText, isDefaultHotkey, recordHotkey, saveHotkeys } from "./hotkeys";

const SAMPLE_TEXT: Record<MarkKind, string> = { fg: "색 있는 글", hl: "칠한 글", ul: "밑줄 글" };
const NO_COLOR = { color: null, colorFrom: 0, colorTo: 0, from: 0, to: 0 };
const SAMPLE_WIDGET: Record<Exclude<FeatureId, MarkKind>, { source: string; node: WidgetNode }> = {
	ruby: { source: "{단어|뜻}", node: { type: "ruby", word: "단어", note: "뜻", ...NO_COLOR } },
	tooltip: { source: "{단어?설명}", node: { type: "tooltip", word: "단어", note: "설명", ...NO_COLOR } },
	progress: { source: "{70%}", node: { type: "progress", value: 70, digits: "70", from: 0, to: 0 } },
};

interface NamedColor {
	id: string;
	name: string;
	hex: string;
}

// Easy Markdown 탭 (PLAN.md 10단계): 미리보기 · 기능마다 켜기/끄기, 단축키, 모양
export class EasyTab {
	private openId: FeatureId | null = "hl";
	private recording: { id: FeatureId; stop: () => void } | null = null;
	// 마지막에 누른 키를 받지 못한 까닭
	private rejected: { id: FeatureId; text: string } | null = null;

	constructor(private plugin: EditorPlusPlugin, private rerender: () => void) {}

	// 탭이나 설정 창을 떠날 때 키 입력 대기를 끝낸다.
	stop(): void {
		this.recording?.stop();
		this.recording = null;
		this.rejected = null;
	}

	render(container: HTMLElement): void {
		this.renderPreview(container);
		if (!hotkeyManagerOf(this.plugin.app)) {
			container.createDiv({ cls: "ep-color-help", text: "이 Obsidian에서는 여기서 단축키를 바꿀 수 없어요. 설정 › 단축키에서 바꿔 주세요." });
		}
		const list = container.createDiv({ cls: "ep-easy-list" });
		for (const feature of EASY_FEATURES) this.renderFeature(list, feature);
		container.createDiv({ cls: "ep-color-help", text: "기능을 꺼도 노트의 글은 바뀌지 않아요. 꾸밈 대신 적힌 기호가 그대로 보여요." });
	}

	private get easy() {
		return this.plugin.settings.easyMarkdown;
	}

	private renderPreview(container: HTMLElement): void {
		const box = container.createDiv({ cls: "ep-easy-preview" });
		box.createDiv({ cls: "ep-easy-preview-label", text: "미리보기" });
		const line = box.createDiv();
		const parts: [FeatureId, string][] = [
			["fg", ", "],
			["hl", ", "],
			["ul", "이 있고, "],
			["ruby", " 위에는 뜻이, "],
			["tooltip", "에는 설명이 붙어요. "],
			["progress", ""],
		];
		for (const [id, after] of parts) {
			this.renderSample(line, id);
			line.appendText(after);
		}
	}

	private renderSample(parent: HTMLElement, id: FeatureId): void {
		const isOn = this.easy.enabled[id];
		if (id === "ruby" || id === "tooltip" || id === "progress") {
			const { source, node } = SAMPLE_WIDGET[id];
			if (isOn) parent.appendChild(renderWidget(node, parent.ownerDocument));
			else parent.appendText(source);
			return;
		}
		if (!isOn) {
			parent.appendText(MARK_DELIMITER[id] + SAMPLE_TEXT[id] + MARK_DELIMITER[id]);
			return;
		}
		// 툴바의 기본색 변수를 써서, 기본색을 바꾸면 미리보기도 바로 바뀐다.
		parent.createSpan({ cls: markClass(id, false), text: SAMPLE_TEXT[id] }).style.setProperty("--ep-em", `var(--ep-last-${id})`);
	}

	private renderFeature(list: HTMLElement, feature: EasyFeature): void {
		const isOpen = this.openId === feature.id;
		const row = list.createDiv({ cls: "ep-easy-feature", attr: { "data-feature": feature.id } });
		const setting = new Setting(row);
		setting.settingEl.toggleClass("is-off", !this.easy.enabled[feature.id]);
		setIcon(setting.nameEl.createSpan({ cls: "ep-easy-chevron" }), isOpen ? "chevron-down" : "chevron-right");
		setting.nameEl.appendText(feature.name);
		setting.infoEl.addEventListener("click", () => {
			this.openId = isOpen ? null : feature.id;
			this.rerender();
		});
		this.renderSample(setting.controlEl.createDiv({ cls: "ep-easy-sample" }), feature.id);
		if (hotkeyManagerOf(this.plugin.app)) this.addHotkeyControl(setting, feature);
		setting.addToggle((toggle) =>
			toggle
				.setTooltip(`${feature.name} 켜기/끄기`)
				.setValue(this.easy.enabled[feature.id])
				.onChange((value) => {
					this.easy.enabled[feature.id] = value;
					this.plugin.easyFeaturesChanged();
					this.rerender();
				}),
		);
		this.renderWarning(row, feature);
		if (isOpen) this.renderLook(row.createDiv({ cls: "ep-easy-look" }), feature.id);
	}

	// ───── 단축키 ─────

	private commandId(feature: EasyFeature): string {
		return `${this.plugin.manifest.id}:${feature.commandId}`;
	}

	private addHotkeyControl(setting: Setting, feature: EasyFeature): void {
		const { app } = this.plugin;
		const id = this.commandId(feature);
		const isRecording = this.recording?.id === feature.id;
		const text = hotkeysOf(app, id).map(hotkeyText).join(", ") || "없음";
		setting.addButton((button) => {
			button
				.setButtonText(isRecording ? "키를 누르세요…" : text)
				.setTooltip("눌러서 단축키 바꾸기")
				.onClick(() => (isRecording ? this.finishRecording() : this.startRecording(feature)));
			button.buttonEl.addClass("ep-easy-key");
			button.buttonEl.toggleClass("is-recording", isRecording);
			button.buttonEl.toggleClass("has-conflict", !isRecording && hotkeyConflicts(app, id).length > 0);
		});
		setting.addExtraButton((button) =>
			button.setIcon("x").setTooltip("단축키 비우기").onClick(() => {
				saveHotkeys(app, id, []);
				this.finishRecording();
			}),
		);
		setting.addExtraButton((button) => {
			button.setIcon("rotate-ccw").setTooltip("기본 단축키로").onClick(() => {
				saveHotkeys(app, id, null);
				this.finishRecording();
			});
			button.extraSettingsEl.toggleClass("ep-easy-dim", isDefaultHotkey(app, id));
		});
	}

	private startRecording(feature: EasyFeature): void {
		this.stop();
		const stop = recordHotkey(this.plugin.app, (result) => {
			this.stop();
			if (result === "needs-modifier") this.rejected = { id: feature.id, text: "Ctrl이나 Alt를 함께 눌러 주세요." };
			else if (result !== "cancel") saveHotkeys(this.plugin.app, this.commandId(feature), [result]);
			this.rerender();
		});
		this.recording = { id: feature.id, stop };
		this.rerender();
	}

	private finishRecording(): void {
		this.stop();
		this.rerender();
	}

	// 겹쳐도 저장은 한다. 무엇과 겹치는지 알려 주고 어느 쪽을 바꿀지는 사용자가 정한다.
	private renderWarning(row: HTMLElement, feature: EasyFeature): void {
		if (this.recording?.id === feature.id || !hotkeyManagerOf(this.plugin.app)) return;
		if (this.rejected?.id === feature.id) {
			row.createDiv({ cls: "ep-easy-warning", text: this.rejected.text });
			return;
		}
		const conflicts = hotkeyConflicts(this.plugin.app, this.commandId(feature));
		if (conflicts.length === 0) return;
		row.createDiv({ cls: "ep-easy-warning", text: `같은 키를 쓰는 명령이 있어요: ${conflicts.join(", ")}. 둘 중 하나를 바꿔 주세요.` });
	}

	// ───── 모양 ─────

	private renderLook(container: HTMLElement, id: FeatureId): void {
		const { easy, plugin } = this;
		if (id === "fg" || id === "hl" || id === "ul") {
			this.addSwatches(container, "기본색", plugin.settings.colors, plugin.settings.lastColor[id], (color) => {
				plugin.settings.lastColor[id] = color.id;
				plugin.colorsChanged();
			});
		}
		if (id === "hl") {
			this.addChoice(container, "하이라이트 모양", [["full", "배경 전체"], ["half", "아래 절반 (형광펜)"]], easy.highlightStyle, (value) => {
				easy.highlightStyle = value;
			});
		}
		if (id === "ul") {
			this.addChoice(container, "굵기", [["1", "얇게"], ["1.5", "보통"], ["3", "굵게"]], String(easy.underlineWidth), (value) => {
				easy.underlineWidth = Number(value);
			});
		}
		if (id === "ruby") this.addRubySize(container);
		if (id === "tooltip") {
			this.addChoice(container, "단어 밑줄", [["dotted", "점선"], ["solid", "실선"], ["none", "없음"]], easy.tooltipLine, (value) => {
				easy.tooltipLine = value;
			});
		}
		if (id === "progress") {
			const colors = [{ id: DEFAULT_PROGRESS_COLOR, name: "분홍 (기본)", hex: DEFAULT_PROGRESS_COLOR }, ...plugin.settings.colors];
			const current = colors.find((c) => c.hex === easy.progressColor)?.id;
			this.addSwatches(container, "막대 색", colors, current, (color) => {
				easy.progressColor = color.hex;
				plugin.easyMarkdownChanged();
			});
			new Setting(container).setName("숫자 보이기").addToggle((toggle) =>
				toggle.setValue(easy.progressNumber).onChange((value) => {
					easy.progressNumber = value;
					plugin.easyMarkdownChanged();
				}),
			);
		}
	}

	private addRubySize(container: HTMLElement): void {
		const { easy } = this;
		const setting = new Setting(container).setName("글자 크기").setDesc(`본문의 ${easy.rubySize}%`);
		setting.addSlider((slider) => {
			slider.setLimits(50, 100, 5).setValue(easy.rubySize);
			// 끄는 동안 계속 반영되도록 change가 아니라 input을 듣는다.
			slider.sliderEl.addEventListener("input", () => {
				easy.rubySize = Number(slider.sliderEl.value);
				setting.setDesc(`본문의 ${easy.rubySize}%`);
				this.plugin.easyMarkdownChanged();
			});
		});
	}

	private addChoice<T extends string>(container: HTMLElement, name: string, options: [T, string][], value: string, set: (value: T) => void): void {
		new Setting(container).setName(name).addDropdown((dropdown) => {
			for (const [key, label] of options) dropdown.addOption(key, label);
			dropdown.setValue(value).onChange((next) => {
				set(next as T);
				this.plugin.easyMarkdownChanged();
			});
		});
	}

	private addSwatches(container: HTMLElement, name: string, colors: NamedColor[], currentId: string | undefined, onPick: (color: NamedColor) => void): void {
		const box = new Setting(container).setName(name).controlEl.createDiv({ cls: "ep-easy-swatches" });
		for (const color of colors) {
			const swatch = box.createEl("button", { cls: "ep-swatch", attr: { "aria-label": color.name } });
			swatch.style.backgroundColor = color.hex;
			swatch.toggleClass("is-last", color.id === currentId);
			swatch.addEventListener("click", () => {
				for (const other of Array.from(box.children)) other.toggleClass("is-last", other === swatch);
				onPick(color);
			});
		}
	}
}
