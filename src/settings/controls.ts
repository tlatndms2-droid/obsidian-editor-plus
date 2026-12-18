import { App, ExtraButtonComponent, Modal, Setting, setIcon, SliderComponent } from "obsidian";
import type { ViewValue } from "../view/viewValues";

// 보기 설정 탭의 모든 행이 같은 방식으로 값을 읽고 쓰게 하는 연결부.
export interface RowContext {
	get(path: string): ViewValue;
	set(path: string, value: ViewValue): void;
	// 값이 어디서 바뀌든(도구 줄·행·눈금자) 모든 칸이 같은 값을 보이도록 다시 맞추는 함수를 등록한다.
	onSync(sync: () => void): void;
}

export interface NumberField {
	path: string;
	name: string;
	desc?: string;
	unit: string;
	min: number;
	max: number;
	step: number;
	// 값이 없을 때 슬라이더 위치와 숫자칸 흐린 글자로 보일 값(기본 테마 근삿값).
	themeDefault: number;
}

export interface ChoiceField {
	path: string;
	name: string;
	desc?: string;
	// [저장 값, 보이는 이름]. 저장 값 ""는 테마 기본값.
	options: [string, string][];
}

const FLASH_MS = 600;

function decimalsOf(step: number): number {
	const text = String(step);
	return text.includes(".") ? text.length - text.indexOf(".") - 1 : 0;
}

function roundToStep(value: number, step: number): number {
	return Number((Math.round(value / step) * step).toFixed(decimalsOf(step)));
}

function flashInvalid(input: HTMLInputElement): void {
	input.addClass("ep-invalid");
	window.setTimeout(() => input.removeClass("ep-invalid"), FLASH_MS);
}

function addResetButton(setting: Setting, ctx: RowContext, path: string): ExtraButtonComponent {
	let reset!: ExtraButtonComponent;
	setting.addExtraButton((button) => {
		reset = button
			.setIcon("rotate-ccw")
			.setTooltip("이 항목만 기본값으로")
			.onClick(() => ctx.set(path, undefined));
		button.extraSettingsEl.addClass("ep-reset");
	});
	return reset;
}

function toggleResetDimmed(reset: ExtraButtonComponent, isDefault: boolean): void {
	reset.extraSettingsEl.toggleClass("is-default", isDefault);
}

// 이름 · 설명 · 슬라이더 · 숫자칸 · ↺ 한 줄 (UI 문서 03·04쪽)
export function addNumberRow(container: HTMLElement, field: NumberField, ctx: RowContext): void {
	const setting = new Setting(container).setName(field.name);
	if (field.desc) setting.setDesc(field.desc);
	setting.settingEl.addClass("ep-row");
	setting.settingEl.dataset.path = field.path;

	let slider!: SliderComponent;
	setting.addSlider((component) => {
		slider = component.setLimits(field.min, field.max, field.step).setDynamicTooltip();
		const sliderEl = component.sliderEl;
		// 끄는 동안 계속 반영되도록 change가 아니라 input을 듣는다.
		sliderEl.addEventListener("input", () => {
			ctx.set(field.path, roundToStep(Number(sliderEl.value), field.step));
		});
	});

	const box = setting.controlEl.createDiv({ cls: "ep-num" });
	const input = box.createEl("input", { cls: "ep-num-input", attr: { type: "number", step: String(field.step) } });
	box.createSpan({ cls: "ep-num-unit", text: field.unit });

	// 치는 즉시 반영한다. 최댓값을 넘으면 바로, 최솟값보다 작으면 다 친 뒤(change)에 끝값으로 맞춘다.
	input.addEventListener("input", () => {
		if (input.value.trim() === "") return;
		let value = Number(input.value);
		if (Number.isNaN(value)) return;
		if (value > field.max) {
			value = field.max;
			input.value = String(value);
			flashInvalid(input);
		}
		if (value >= field.min) ctx.set(field.path, value);
	});
	input.addEventListener("change", () => {
		if (input.value.trim() === "") return;
		const value = Number(input.value);
		if (Number.isNaN(value) || value < field.min) {
			input.value = String(field.min);
			flashInvalid(input);
			ctx.set(field.path, field.min);
		}
	});

	const reset = addResetButton(setting, ctx, field.path);

	ctx.onSync(() => {
		const value = ctx.get(field.path);
		const number = typeof value === "number" ? value : undefined;
		// setValue를 거쳐야 Obsidian이 슬라이더 채움 비율도 함께 맞춘다. onChange를 쓰지 않아 저장이 다시 일어나지 않는다.
		slider.setValue(number ?? field.themeDefault);
		// 치는 중인 칸은 건드리지 않는다.
		if (input.ownerDocument.activeElement !== input) input.value = number === undefined ? "" : String(number);
		input.placeholder = String(field.themeDefault);
		toggleResetDimmed(reset, number === undefined);
	});
}

// 이름 · 설명 · 고르기 칸 · ↺ 한 줄 (글꼴·굵기)
export function addChoiceRow(container: HTMLElement, field: ChoiceField, ctx: RowContext): void {
	const setting = new Setting(container).setName(field.name);
	if (field.desc) setting.setDesc(field.desc);
	setting.settingEl.addClass("ep-row");
	setting.settingEl.dataset.path = field.path;

	setting.addDropdown((dropdown) => {
		dropdown.selectEl.addClass("ep-choice");
		bindChoice(dropdown.selectEl, field, ctx);
	});
	const reset = addResetButton(setting, ctx, field.path);
	ctx.onSync(() => toggleResetDimmed(reset, ctx.get(field.path) === undefined));
}

export function fillChoiceOptions(select: HTMLSelectElement, options: [string, string][]): void {
	select.empty();
	for (const [value, label] of options) select.createEl("option", { value, text: label });
}

// 고르기 칸 하나를 값과 묶는다. 도구 줄과 설정 행이 함께 쓴다.
export function bindChoice(select: HTMLSelectElement, field: ChoiceField, ctx: RowContext): void {
	select.dataset.path = field.path;
	fillChoiceOptions(select, field.options);
	select.addEventListener("change", () => {
		const raw = select.value;
		const numeric = raw !== "" && !Number.isNaN(Number(raw));
		ctx.set(field.path, raw === "" ? undefined : numeric ? Number(raw) : raw);
	});
	ctx.onSync(() => {
		const value = ctx.get(field.path);
		const text = value === undefined ? "" : String(value);
		// 목록에 없는 값(예: 다른 PC에서 고른 글꼴)도 보이게 넣어 둔다.
		if (!Array.from(select.options).some((o) => o.value === text)) select.createEl("option", { value: text, text });
		select.value = text;
	});
}

// 이름을 누르면 접히고 펼쳐지는 구역 (UI 문서 03쪽 4번)
export function addSection(
	container: HTMLElement,
	title: string,
	isOpen: boolean,
	onToggle: (open: boolean) => void,
): HTMLElement {
	const section = container.createDiv({ cls: "ep-section" });
	const header = section.createEl("button", { cls: "ep-section-header" });
	const chevron = header.createSpan({ cls: "ep-section-chevron" });
	header.createSpan({ text: title });
	const body = section.createDiv({ cls: "ep-section-body" });

	const show = (open: boolean) => {
		setIcon(chevron, open ? "chevron-down" : "chevron-right");
		body.toggle(open);
		section.toggleClass("is-open", open);
	};
	show(isOpen);
	header.addEventListener("click", () => {
		const open = !section.hasClass("is-open");
		show(open);
		onToggle(open);
	});
	return body;
}

export interface ConfirmOptions {
	title: string;
	text: string;
	confirmText: string;
	onConfirm: () => void;
}

// 되돌리기 어려운 일(전체 기본값, 처음 구성으로) 앞에 묻는 창
export class ConfirmModal extends Modal {
	constructor(app: App, private options: ConfirmOptions) {
		super(app);
	}

	onOpen(): void {
		this.setTitle(this.options.title);
		this.contentEl.createEl("p", { text: this.options.text });
		new Setting(this.contentEl)
			.addButton((b) => b.setButtonText("취소").onClick(() => this.close()))
			.addButton((b) =>
				b
					.setButtonText(this.options.confirmText)
					.setWarning()
					.onClick(() => {
						this.options.onConfirm();
						this.close();
					}),
			);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
