import { App, Modal } from "obsidian";
import { hexToHsv, Hsv, hsvToHex, normalizeHex } from "./colorMath";

export interface ColorPickerOptions {
	hex: string;
	confirmText: string;
	onConfirm(hex: string): void;
}

// 색 고르기 창 (UI 문서 07쪽): 색판 · 색상 막대 · 16진수 칸.
export class ColorPickerModal extends Modal {
	private hsv: Hsv;
	private board!: HTMLElement;
	private boardDot!: HTMLElement;
	private hueThumb!: HTMLElement;
	private swatch!: HTMLElement;
	private hexInput!: HTMLInputElement;

	constructor(app: App, private options: ColorPickerOptions) {
		super(app);
		this.hsv = hexToHsv(options.hex);
	}

	onOpen(): void {
		this.modalEl.addClass("ep-color-picker-modal");
		this.setTitle("색 고르기");
		const { contentEl } = this;

		this.board = contentEl.createDiv({ cls: "ep-cp-board" });
		this.boardDot = this.board.createSpan({ cls: "ep-cp-board-dot" });
		trackPointer(this.board, (x, y) => {
			this.hsv = { ...this.hsv, s: x, v: 1 - y };
			this.refresh(true);
		});

		const hue = contentEl.createDiv({ cls: "ep-cp-hue" });
		this.hueThumb = hue.createSpan({ cls: "ep-cp-hue-thumb" });
		trackPointer(hue, (x) => {
			this.hsv = { ...this.hsv, h: Math.min(x * 360, 359.9) };
			this.refresh(true);
		});

		const row = contentEl.createDiv({ cls: "ep-cp-row" });
		this.swatch = row.createSpan({ cls: "ep-swatch" });
		this.hexInput = row.createEl("input", { cls: "ep-cp-hex", attr: { type: "text", spellcheck: "false" } });
		this.hexInput.addEventListener("input", () => {
			const hex = normalizeHex(this.hexInput.value);
			this.hexInput.toggleClass("is-invalid", !hex);
			if (!hex) return;
			this.hsv = hexToHsv(hex);
			this.refresh(false);
		});

		const buttons = contentEl.createDiv({ cls: "modal-button-container" });
		buttons.createEl("button", { text: "취소" }).addEventListener("click", () => this.close());
		const ok = buttons.createEl("button", { cls: "mod-cta", text: this.options.confirmText });
		ok.addEventListener("click", () => {
			this.options.onConfirm(hsvToHex(this.hsv));
			this.close();
		});

		this.refresh(true);
	}

	onClose(): void {
		this.contentEl.empty();
	}

	// 16진수 칸에 쓰는 중에는 칸 글을 덮어쓰지 않는다.
	private refresh(updateInput: boolean): void {
		const hex = hsvToHex(this.hsv);
		this.board.style.backgroundColor = hsvToHex({ h: this.hsv.h, s: 1, v: 1 });
		this.boardDot.style.left = `${this.hsv.s * 100}%`;
		this.boardDot.style.top = `${(1 - this.hsv.v) * 100}%`;
		this.hueThumb.style.left = `${(this.hsv.h / 360) * 100}%`;
		this.swatch.style.backgroundColor = hex;
		if (updateInput) {
			this.hexInput.value = hex;
			this.hexInput.removeClass("is-invalid");
		}
	}
}

// 누른 채 끄는 동안 요소 안 위치를 0~1로 알려 준다.
function trackPointer(el: HTMLElement, onMove: (x: number, y: number) => void): void {
	const report = (evt: PointerEvent) => {
		const rect = el.getBoundingClientRect();
		const clamp = (n: number) => Math.min(Math.max(n, 0), 1);
		onMove(clamp((evt.clientX - rect.left) / rect.width), clamp((evt.clientY - rect.top) / rect.height));
	};
	el.addEventListener("pointerdown", (evt) => {
		el.setPointerCapture(evt.pointerId);
		report(evt);
	});
	el.addEventListener("pointermove", (evt) => {
		if (el.hasPointerCapture(evt.pointerId)) report(evt);
	});
}
