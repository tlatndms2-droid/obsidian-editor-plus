import { Editor, Notice, setIcon, setTooltip } from "obsidian";
import type EditorPlusPlugin from "../main";
import type { ColorEntry } from "../settings/data";
import { HIGHLIGHT_COLOR_COMMAND, TEXT_COLOR_COMMAND, UNDERLINE_COLOR_COMMAND } from "../toolbar/model";
import { applyColor, Change, clearColor, MarkKind } from "../easy/syntax";

// 툴바 색 도구는 Easy Markdown 새 표기(!!#hex:글!! ==#hex:글== __#hex:글__)로 칠한다.
export type ColorKind = MarkKind;
const KINDS: ColorKind[] = ["fg", "hl", "ul"];

const COMMAND_OF: Record<ColorKind, string> = { fg: TEXT_COLOR_COMMAND, hl: HIGHLIGHT_COLOR_COMMAND, ul: UNDERLINE_COLOR_COMMAND };
const LABEL_OF: Record<ColorKind, string> = { fg: "글자색", hl: "하이라이트", ul: "밑줄" };
const ICON_OF: Record<ColorKind, string> = { fg: "baseline", hl: "highlighter", ul: "underline" };
// 색 버튼의 막대 색. 툴바는 3·4단계가 그리므로, 버튼을 다시 그리지 않고 변수만 바꾼다.
const BAR_VAR: Record<ColorKind, string> = { fg: "--ep-last-fg", hl: "--ep-last-hl", ul: "--ep-last-ul" };
const BRUSH_CLASS: Record<ColorKind, string> = { fg: "ep-brush-fg", hl: "ep-brush-hl", ul: "ep-brush-ul" };
const POPUP_OPEN_CLASS = "is-color-open";

export type BrushListener = (brush: ColorKind | null) => void;

// 글자색·하이라이트 명령, 색 목록 팝업, 서식 브러시 (UI 문서 10쪽).
export class ColorTools {
	private brush: ColorKind | null = null;
	private brushListeners = new Set<BrushListener>();
	private popup: { kind: ColorKind; el: HTMLElement; button: HTMLElement | null; close: () => void } | null = null;
	// 명령은 툴바 버튼에서도, 단축키에서도 불린다. 버튼에서 불렸으면 그 버튼 아래에 팝업을 띄운다.
	private pressedButton: HTMLElement | null = null;

	constructor(private plugin: EditorPlusPlugin) {}

	load(): void {
		for (const kind of KINDS) {
			this.plugin.addCommand({
				id: COMMAND_OF[kind].replace("editor-plus:", ""),
				name: LABEL_OF[kind],
				icon: ICON_OF[kind],
				callback: () => this.press(kind),
			});
		}
		this.watchDocument(document);
		this.plugin.registerEvent(this.plugin.app.workspace.on("window-open", (_w, win) => this.watchDocument(win.document)));
	}

	unload(): void {
		this.closePopup();
		this.setBrush(null);
	}

	isBrushOn(): boolean {
		return this.brush !== null;
	}

	getBrush(): ColorKind | null {
		return this.brush;
	}

	onBrushChange(listener: BrushListener): () => void {
		this.brushListeners.add(listener);
		return () => this.brushListeners.delete(listener);
	}

	// 막대 색 변수. 보기 설정처럼 창마다(body마다) 입힌다.
	applyBarColors(body: HTMLElement): void {
		for (const kind of KINDS) {
			const color = this.lastColor(kind);
			if (color) body.style.setProperty(BAR_VAR[kind], color.hex);
			else body.style.removeProperty(BAR_VAR[kind]);
		}
	}

	clearBarColors(body: HTMLElement): void {
		for (const kind of KINDS) body.style.removeProperty(BAR_VAR[kind]);
		body.removeClasses(Object.values(BRUSH_CLASS));
	}

	// 버튼 한 번: 색 목록. 고른 색은 고른 글에 칠하고, 그 종류의 Easy Markdown 기본색이 된다.
	// 목록이 열린 채 또 누르면(두 번) 브러시 켜기. 브러시가 켜진 버튼을 누르면 끄기.
	private press(kind: ColorKind): void {
		const button = this.takePressedButton(kind);
		if (this.brush === kind) {
			this.setBrush(null);
			return;
		}
		if (this.popup?.kind === kind) {
			this.closePopup();
			this.setBrush(kind);
			return;
		}
		this.setBrush(null);
		this.openPopup(kind, button);
	}

	private takePressedButton(kind: ColorKind): HTMLElement | null {
		const button = this.pressedButton;
		this.pressedButton = null;
		return button?.dataset.command === COMMAND_OF[kind] ? button : null;
	}

	// ───── 팝업 ─────

	private openPopup(kind: ColorKind, button: HTMLElement | null): void {
		this.closePopup();
		const doc = button?.ownerDocument ?? activeDocument;
		const el = doc.body.createDiv({ cls: "ep-color-popup menu" });
		el.dataset.kind = kind;
		el.createDiv({ cls: "ep-color-popup-title", text: LABEL_OF[kind] });

		const swatches = el.createDiv({ cls: "ep-color-popup-swatches" });
		for (const color of this.plugin.settings.colors) {
			const swatch = swatches.createEl("button", { cls: "ep-swatch", attr: { "aria-label": color.name } });
			swatch.style.backgroundColor = color.hex;
			swatch.toggleClass("is-last", color.id === this.plugin.settings.lastColor[kind]);
			setTooltip(swatch, color.name, { delay: 300 });
			swatch.addEventListener("click", () => {
				this.closePopup();
				this.paint(kind, color);
			});
		}

		el.createDiv({ cls: "menu-separator" });
		this.addPopupItem(el, "eraser", "색 지우기", () => this.erase(kind));
		const register = this.addPopupItem(el, null, "색 등록", () => this.plugin.openSettings("color"));
		setIcon(register.createSpan({ cls: "ep-color-popup-chevron" }), "chevron-right");

		this.placePopup(el, button);
		button?.addClass(POPUP_OPEN_CLASS);

		// 팝업 밖을 누르거나 Esc면 닫는다. 색 버튼 자신을 누를 때는 press()가 처리한다.
		const onPointerDown = (evt: PointerEvent) => {
			const target = evt.target as Node;
			if (el.contains(target)) return;
			if ((target as HTMLElement).closest?.(`[data-command="${COMMAND_OF[kind]}"]`)) return;
			this.closePopup();
		};
		const onKey = (evt: KeyboardEvent) => {
			if (evt.key === "Escape") this.closePopup();
		};
		doc.addEventListener("pointerdown", onPointerDown, true);
		doc.addEventListener("keydown", onKey, true);
		this.popup = {
			kind,
			el,
			button,
			close: () => {
				doc.removeEventListener("pointerdown", onPointerDown, true);
				doc.removeEventListener("keydown", onKey, true);
				button?.removeClass(POPUP_OPEN_CLASS);
				el.remove();
			},
		};
	}

	private addPopupItem(el: HTMLElement, icon: string | null, text: string, onClick: () => void): HTMLElement {
		const item = el.createDiv({ cls: "menu-item ep-color-popup-item" });
		const iconEl = item.createSpan({ cls: "menu-item-icon" });
		if (icon) setIcon(iconEl, icon);
		item.createSpan({ cls: "menu-item-title", text });
		item.addEventListener("click", () => {
			this.closePopup();
			onClick();
		});
		return item;
	}

	// 버튼 아래. 버튼 없이(단축키·명령 팔레트) 불렸으면 커서 아래.
	private placePopup(el: HTMLElement, button: HTMLElement | null): void {
		let rect: { left: number; bottom: number } | null = button?.getBoundingClientRect() ?? null;
		if (!rect) {
			const editor = this.activeEditor();
			const cm = (editor as unknown as { cm?: { coordsAtPos(pos: number): { left: number; bottom: number } | null; state: { selection: { main: { head: number } } } } })?.cm;
			rect = cm?.coordsAtPos(cm.state.selection.main.head) ?? null;
		}
		const view = el.ownerDocument.defaultView ?? window;
		const left = Math.min(rect?.left ?? 100, view.innerWidth - el.offsetWidth - 8);
		const top = Math.min((rect?.bottom ?? 100) + 4, view.innerHeight - el.offsetHeight - 8);
		el.style.left = `${Math.max(left, 8)}px`;
		el.style.top = `${Math.max(top, 8)}px`;
	}

	private closePopup(): void {
		this.popup?.close();
		this.popup = null;
	}

	// ───── 칠하기 ─────

	private paint(kind: ColorKind, color: ColorEntry): void {
		this.plugin.settings.lastColor[kind] = color.id;
		this.plugin.colorsChanged();
		// 고른 글이 없으면 기본색만 바꾼다(다음에 기호·단축키로 쓸 색).
		if (!this.activeEditor()?.somethingSelected()) return;
		this.editSelection((line, from, to) => applyColor(line, from, to, kind, color.hex), "한 줄 안의 글을 골라 주세요.");
	}

	private erase(kind: ColorKind): void {
		this.editSelection((line, from, to) => clearColor(line, from, to, kind), `지울 ${LABEL_OF[kind]}이 없어요.`);
	}

	// 고른 글(한 줄 안)을 바꾼다. 바꿀 수 없으면 알림만 띄운다.
	private editSelection(make: (line: string, from: number, to: number) => Change | null, failMessage: string): boolean {
		const editor = this.activeEditor();
		if (!editor) {
			new Notice("편집 중인 노트가 없어요.");
			return false;
		}
		const anchor = editor.getCursor("from");
		const head = editor.getCursor("to");
		if (anchor.line !== head.line) {
			new Notice("한 줄 안의 글을 골라 주세요.");
			return false;
		}
		const line = editor.getLine(anchor.line);
		const change = make(line, anchor.ch, head.ch);
		if (!change || (change.from === change.to && change.insert === "")) {
			new Notice(failMessage);
			return false;
		}
		const at = (ch: number) => ({ line: anchor.line, ch });
		editor.transaction({
			changes: [{ from: at(change.from), to: at(change.to), text: change.insert }],
			selection: { from: at(change.selectFrom), to: at(change.selectTo) },
		});
		editor.focus();
		return true;
	}

	private activeEditor(): Editor | null {
		return this.plugin.app.workspace.activeEditor?.editor ?? null;
	}

	private lastColor(kind: ColorKind): ColorEntry | undefined {
		const { colors, lastColor } = this.plugin.settings;
		return colors.find((c) => c.id === lastColor[kind]) ?? colors[0];
	}

	// ───── 서식 브러시 ─────

	private setBrush(kind: ColorKind | null): void {
		if (this.brush === kind) return;
		if (kind && !this.lastColor(kind)) {
			new Notice("색 목록이 비어 있어요. 설정 › editor-plus › 색에서 먼저 등록해 주세요.");
			return;
		}
		this.brush = kind;
		this.plugin.forEachViewDocument((doc) => {
			doc.body.removeClasses(Object.values(BRUSH_CLASS));
			if (kind) doc.body.addClass(BRUSH_CLASS[kind]);
		});
		for (const listener of this.brushListeners) listener(kind);
	}

	// 켜진 동안 편집기에서 글을 고르고 손을 떼면 바로 칠한다. 칠한 뒤 커서는 그 글 끝으로 옮겨 다음 고르기를 기다린다.
	private paintWithBrush(): void {
		const kind = this.brush;
		const editor = this.activeEditor();
		if (!kind || !editor || !editor.somethingSelected()) return;
		const color = this.lastColor(kind);
		if (!color) return;
		const done = this.editSelection((line, from, to) => applyColor(line, from, to, kind, color.hex), "한 줄 안의 글을 골라 주세요.");
		if (done) editor.setCursor(editor.getCursor("to"));
	}

	private watchDocument(doc: Document): void {
		// 툴바 버튼의 click 처리(명령 실행)보다 먼저, 어느 버튼이 눌렸는지 적어 둔다.
		this.plugin.registerDomEvent(
			doc,
			"click",
			(evt) => {
				const button = (evt.target as HTMLElement).closest?.<HTMLElement>("[data-command]");
				this.pressedButton = button ?? null;
				window.setTimeout(() => (this.pressedButton = null), 0);
			},
			{ capture: true },
		);
		this.plugin.registerDomEvent(doc, "keydown", (evt) => {
			if (evt.key === "Escape" && this.brush && !this.popup) this.setBrush(null);
		}, { capture: true });
		this.plugin.registerDomEvent(doc, "mouseup", (evt) => {
			if (!this.brush) return;
			if (!(evt.target as HTMLElement).closest?.(".cm-editor")) return;
			// 마우스를 뗀 직후에 편집기가 고른 범위를 확정하므로 한 박자 늦춘다.
			window.setTimeout(() => this.paintWithBrush(), 0);
		});
	}
}
