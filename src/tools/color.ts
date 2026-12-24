import { Editor, Notice, setIcon, setTooltip } from "obsidian";
import type EditorPlusPlugin from "../main";
import type { ColorEntry } from "../settings/data";
import { HIGHLIGHT_COLOR_COMMAND, TEXT_COLOR_COMMAND, UNDERLINE_COLOR_COMMAND } from "../toolbar/model";
import { applyColor, Change, clearColor, findMarkAround, MarkKind } from "../easy/syntax";

// 툴바 색 도구는 Easy Markdown 새 표기(!!#hex:글!! ==#hex:글== __#hex:글__)로 칠한다.
export type ColorKind = MarkKind;
const KINDS: ColorKind[] = ["fg", "hl", "ul"];

const COMMAND_OF: Record<ColorKind, string> = { fg: TEXT_COLOR_COMMAND, hl: HIGHLIGHT_COLOR_COMMAND, ul: UNDERLINE_COLOR_COMMAND };
const LABEL_OF: Record<ColorKind, string> = { fg: "글자색", hl: "하이라이트", ul: "밑줄" };
const ICON_OF: Record<ColorKind, string> = { fg: "baseline", hl: "highlighter", ul: "underline" };
// 색 버튼의 막대 색. 툴바는 3·4단계가 그리므로, 버튼을 다시 그리지 않고 변수만 바꾼다.
const BAR_VAR: Record<ColorKind, string> = { fg: "--ep-last-fg", hl: "--ep-last-hl", ul: "--ep-last-ul" };
const POPUP_OPEN_CLASS = "is-color-open";

// 글자색·하이라이트 명령, 색 목록 팝업 (PLAN.md 10단계).
export class ColorTools {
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
				// 편집기 명령이어야 UCT 컴포지션 화면이 막지 않는다(편집기용이 아닌 명령을 걸러 냄).
				editorCallback: () => this.press(kind),
			});
		}
		this.watchDocument(document);
		this.plugin.registerEvent(this.plugin.app.workspace.on("window-open", (_w, win) => this.watchDocument(win.document)));
	}

	unload(): void {
		this.closePopup();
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
	}

	// 버튼을 누르면 골라져 있는 색으로 바로 칠하고 색 목록을 연다.
	// 이미 칠한 글이면 그대로 두고, 고른 글이 없으면 칠하지 않고 색 목록만 연다.
	private press(kind: ColorKind): void {
		const button = this.takePressedButton(kind);
		if (!this.plugin.settings.easyMarkdown.enabled[kind]) {
			new Notice(`${LABEL_OF[kind]} 기능이 꺼져 있어요. 설정 › editor-plus › Easy Markdown에서 켤 수 있어요.`);
			return;
		}
		const color = this.lastColor(kind);
		if (color && this.activeEditor()?.somethingSelected() && !this.isPainted(kind) && !this.paint(kind, color)) return;
		this.openPopup(kind, button);
	}

	private isPainted(kind: ColorKind): boolean {
		const editor = this.activeEditor();
		if (!editor) return false;
		const from = editor.getCursor("from");
		const to = editor.getCursor("to");
		return from.line === to.line && findMarkAround(editor.getLine(from.line), from.ch, to.ch, kind) !== null;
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
		// 색을 눌러도 편집기의 선택과 초점이 그대로 남게 한다.
		el.addEventListener("mousedown", (evt) => evt.preventDefault());
		el.createDiv({ cls: "ep-color-popup-title", text: LABEL_OF[kind] });

		const swatches = el.createDiv({ cls: "ep-color-popup-swatches" });
		for (const color of this.plugin.settings.colors) {
			const swatch = swatches.createEl("button", { cls: "ep-swatch", attr: { "aria-label": color.name } });
			swatch.style.backgroundColor = color.hex;
			swatch.toggleClass("is-last", color.id === this.plugin.settings.lastColor[kind]);
			setTooltip(swatch, color.name, { delay: 300 });
			// 목록은 열어 둔다. 색을 바꿔 가며 볼 수 있다.
			swatch.addEventListener("click", () => {
				this.pickColor(kind, color);
				for (const other of Array.from(swatches.children)) other.toggleClass("is-last", other === swatch);
				this.placeSoon(el, button);
			});
		}

		el.createDiv({ cls: "menu-separator" });
		this.addPopupItem(el, "eraser", "색 지우기", () => this.erase(kind));
		const register = this.addPopupItem(el, null, "색 등록", () => this.plugin.openSettings("color"));
		setIcon(register.createSpan({ cls: "ep-color-popup-chevron" }), "chevron-right");

		this.placePopup(el, button);
		this.placeSoon(el, button);
		button?.addClass(POPUP_OPEN_CLASS);

		// 팝업 밖을 누르거나 Esc면 닫는다. 색 버튼 자신을 누를 때는 press()가 처리한다.
		const onPointerDown = (evt: PointerEvent) => {
			const target = evt.target as Node;
			if (el.contains(target)) return;
			if ((target as HTMLElement).closest?.(`[data-command="${COMMAND_OF[kind]}"]`)) return;
			this.closePopup();
		};
		const onKey = (evt: KeyboardEvent) => {
			if (evt.key !== "Escape") return;
			evt.preventDefault();
			evt.stopPropagation();
			this.closePopup();
		};
		// Obsidian이 Esc를 창(window) 단계에서 받아 문서로 내려보내지 않으므로 창 단계에서 받는다.
		const win = doc.defaultView ?? window;
		doc.addEventListener("pointerdown", onPointerDown, true);
		win.addEventListener("keydown", onKey, true);
		this.popup = {
			kind,
			el,
			button,
			close: () => {
				doc.removeEventListener("pointerdown", onPointerDown, true);
				win.removeEventListener("keydown", onKey, true);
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

	// 칠하면 글이 밀려 드래그 툴바가 옮겨 간다. 옮긴 뒤의 버튼 자리에 다시 맞춘다.
	private placeSoon(el: HTMLElement, button: HTMLElement | null): void {
		const win = el.ownerDocument.defaultView ?? window;
		win.requestAnimationFrame(() =>
			win.requestAnimationFrame(() => {
				if (el.isConnected && (!button || button.isConnected)) this.placePopup(el, button);
			}),
		);
	}

	private closePopup(): void {
		this.popup?.close();
		this.popup = null;
	}

	// ───── 칠하기 ─────

	// 색 목록에서 고른 색은 다음에 누를 때의 색이 된다. 고른 글이 없으면 색만 바꾼다.
	private pickColor(kind: ColorKind, color: ColorEntry): void {
		this.plugin.settings.lastColor[kind] = color.id;
		this.plugin.colorsChanged();
		if (this.activeEditor()?.somethingSelected()) this.paint(kind, color);
	}

	private paint(kind: ColorKind, color: ColorEntry): boolean {
		return this.editSelection((line, from, to) => applyColor(line, from, to, kind, color.hex), "이 글은 칠할 수 없어요. 이미 칠한 곳과 겹치지 않게 골라 주세요.");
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
	}
}
