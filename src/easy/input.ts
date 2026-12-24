import type { Transaction } from "@codemirror/state";
import { EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view";
import type { ColorEntry } from "../settings/data";
import type { IsFeatureOn } from "./features";
import { DotKind, inCode, isLivePreview } from "./live";
import { canOpenAt, closesMark, delimiterBefore, findMarks, MarkKind } from "./syntax";

// 색 메뉴. 기호를 치거나, 단축키를 누르거나, ●을 누르면 커서 아래에 뜬다.
// 메뉴는 늘 "여는 기호 바로 뒤의 #hex:"를 고친다: 있으면 바꾸고, 없으면 넣는다.

export interface EasyColors {
	palette(): ColorEntry[];
	// 툴바에서 고른 기본색. 윗주·툴팁은 기본값이 "색 없음"이라 null.
	defaultColor(kind: DotKind): ColorEntry | null;
}

const KIND_LABEL: Record<DotKind, string> = { fg: "글자색", hl: "하이라이트", ul: "밑줄", ruby: "윗주", tooltip: "툴팁" };
const COLOR_PREFIX_RE = /^#[0-9a-fA-F]{3,8}:/;

interface MenuTarget {
	openerPos: number;
	openerLength: number;
	kind: DotKind;
	// 기호를 쳐서 연 메뉴: 닫는 기호를 칠 때까지 기다린다.
	typed: boolean;
}

// 여는 기호 뒤의 색 정보를 hex로 바꾼다(null이면 뺀다). 여는 기호가 사라졌으면 아무것도 하지 않는다.
export function setColorAt(view: EditorView, openerPos: number, openerLength: number, hex: string | null): boolean {
	const state = view.state;
	if (openerPos < 0 || openerPos + openerLength > state.doc.length) return false;
	const at = openerPos + openerLength;
	const existing = COLOR_PREFIX_RE.exec(state.sliceDoc(at, Math.min(at + 12, state.doc.length)))?.[0] ?? "";
	const insert = hex ? `${hex}:` : "";
	const head = state.selection.main.head;
	// 커서가 바로 여는 기호 뒤에 있으면 넣은 색 정보 뒤로 보낸다(글을 이어 쓰도록).
	const selection = head === at && state.selection.main.empty ? { anchor: at + insert.length } : undefined;
	view.dispatch({ changes: { from: at, to: at + existing.length, insert }, selection, userEvent: "easy-markdown.color" });
	return true;
}

// 그 자리 색 꾸밈을 벗긴다(안의 글만 남김).
function clearMarkAt(view: EditorView, openerPos: number, kind: MarkKind): void {
	const line = view.state.doc.lineAt(openerPos);
	const mark = findMarks(line.text).find((m) => !m.legacy && m.kind === kind && line.from + m.from === openerPos);
	if (!mark) return;
	view.dispatch({
		changes: { from: openerPos, to: line.from + mark.to, insert: line.text.slice(mark.textFrom, mark.textTo) },
		userEvent: "easy-markdown.color",
	});
}

class ColorMenu {
	private el: HTMLElement | null = null;
	private cleanup: (() => void) | null = null;

	isOpen(): boolean {
		return this.el !== null;
	}

	open(view: EditorView, target: MenuTarget, colors: EasyColors, onDone: () => void): void {
		this.close();
		// 캔버스 카드 편집기는 iframe 안이라, 메뉴는 바깥 창에 띄워 카드에 갇히지 않게 한다.
		const doc = topDocument(view);
		const el = doc.body.createDiv({ cls: "ep-em-menu menu" });
		el.createDiv({ cls: "ep-em-menu-title", text: KIND_LABEL[target.kind] });
		const pick = (hex: string | null) => {
			this.close();
			setColorAt(view, target.openerPos, target.openerLength, hex);
			onDone();
			view.focus();
		};

		const def = colors.defaultColor(target.kind);
		this.addItem(el, def?.hex ?? null, def ? `기본값 · ${def.name}` : "기본값 · 색 없음", () => pick(def?.hex ?? null));
		el.createDiv({ cls: "menu-separator" });
		for (const color of colors.palette()) this.addItem(el, color.hex, color.name, () => pick(color.hex));
		if (!target.typed && target.kind !== "ruby" && target.kind !== "tooltip") {
			el.createDiv({ cls: "menu-separator" });
			this.addItem(el, null, "꾸밈 지우기", () => {
				this.close();
				clearMarkAt(view, target.openerPos, target.kind as MarkKind);
				onDone();
				view.focus();
			});
		}

		this.place(view, el);
		const onPointerDown = (evt: PointerEvent) => {
			if (!el.contains(evt.target as Node)) {
				this.close();
				onDone();
			}
		};
		// Obsidian이 Esc를 창(window) 단계에서 받아 문서로 내려보내지 않으므로 창 단계에서 받는다.
		// 편집기 창과 메뉴 창이 다를 수 있어(캔버스 iframe) 둘 다 듣는다.
		const docs = [...new Set([doc, view.dom.ownerDocument])];
		const wins = docs.map((d) => d.defaultView ?? window);
		const onKeyDown = (evt: KeyboardEvent) => {
			if (evt.key !== "Escape") return;
			evt.preventDefault();
			evt.stopPropagation();
			this.close();
			onDone();
		};
		for (const d of docs) d.addEventListener("pointerdown", onPointerDown, true);
		for (const w of wins) w.addEventListener("keydown", onKeyDown, true);
		this.el = el;
		this.cleanup = () => {
			for (const d of docs) d.removeEventListener("pointerdown", onPointerDown, true);
			for (const w of wins) w.removeEventListener("keydown", onKeyDown, true);
		};
	}

	close(): void {
		this.cleanup?.();
		this.cleanup = null;
		this.el?.remove();
		this.el = null;
	}

	private addItem(el: HTMLElement, hex: string | null, title: string, onPick: () => void): void {
		const item = el.createDiv({ cls: "menu-item ep-em-menu-item" });
		const dot = item.createSpan({ cls: "ep-em-menu-dot" });
		if (hex) dot.style.backgroundColor = hex;
		else dot.addClass("is-empty");
		item.createSpan({ cls: "menu-item-title", text: title });
		// 편집기 초점·커서를 빼앗지 않도록 mousedown에서 고른다.
		item.addEventListener("mousedown", (evt) => {
			evt.preventDefault();
			evt.stopPropagation();
			onPick();
		});
	}

	// 커서 아래. 아래 공간이 없으면 위.
	private place(view: EditorView, el: HTMLElement): void {
		const inner = view.coordsAtPos(view.state.selection.main.head) ?? { left: 100, top: 100, bottom: 100 };
		const topLeft = toTopCoords(view, inner.left, inner.top);
		const bottom = toTopCoords(view, inner.left, inner.bottom).y;
		const coords = { left: topLeft.x, top: topLeft.y, bottom };
		const win = el.ownerDocument.defaultView ?? window;
		const left = Math.max(8, Math.min(coords.left, win.innerWidth - el.offsetWidth - 8));
		let top = coords.bottom + 4;
		if (top + el.offsetHeight > win.innerHeight - 8) top = coords.top - el.offsetHeight - 4;
		el.style.left = `${left}px`;
		el.style.top = `${Math.max(8, top)}px`;
	}
}

// 편집기가 iframe(캔버스 카드) 안에 있으면 가장 바깥 문서.
export function topDocument(view: EditorView): Document {
	let win: Window | null = view.dom.ownerDocument.defaultView;
	while (win?.frameElement) win = win.frameElement.ownerDocument.defaultView;
	return win?.document ?? view.dom.ownerDocument;
}

// 가장 바깥 문서에서 이 편집기가 놓인 요소. 캔버스 카드면 그 카드의 iframe.
export function frameInTop(view: EditorView): HTMLElement {
	let el: HTMLElement = view.dom;
	for (let frame = frameOf(el); frame; frame = frameOf(el)) el = frame;
	return el;
}

function frameOf(el: HTMLElement): HTMLElement | null {
	return (el.ownerDocument.defaultView?.frameElement as HTMLElement | null | undefined) ?? null;
}

// 편집기 안 좌표 → 바깥 창 좌표 (iframe 위치·확대/축소 보정). easy-markdown 0.3.0과 같은 계산.
export function toTopCoords(view: EditorView, x: number, y: number): { x: number; y: number } {
	let win: Window | null = view.dom.ownerDocument.defaultView;
	while (win?.frameElement) {
		const frame = win.frameElement as HTMLElement;
		const r = frame.getBoundingClientRect();
		const sx = frame.clientWidth ? r.width / frame.clientWidth : 1;
		const sy = frame.clientHeight ? r.height / frame.clientHeight : 1;
		x = r.left + (x + frame.clientLeft) * sx;
		y = r.top + (y + frame.clientTop) * sy;
		win = frame.ownerDocument.defaultView;
	}
	return { x, y };
}

// 글자를 쳐서 생긴 거래. Obsidian은 _를 짝으로 넣고(_|_) 두 번째 _는 글을 바꾸지 않고 커서만 넘기므로
// 글이 바뀌지 않은 입력 거래도 본다.
function isTyping(tr: Transaction): boolean {
	return tr.isUserEvent("input") && !tr.isUserEvent("input.paste") && !tr.isUserEvent("input.drop");
}

// 편집기마다 하나: 색 메뉴와 "기호를 쳐서 연 메뉴"의 상태를 갖는다.
export class EasyInput {
	private menu = new ColorMenu();
	private target: MenuTarget | null = null;

	constructor(
		private view: EditorView,
		private colors: EasyColors,
		private isOn: IsFeatureOn,
	) {}

	openMenu(openerPos: number, openerLength: number, kind: DotKind, typed = false): void {
		this.target = { openerPos, openerLength, kind, typed };
		this.menu.open(this.view, this.target, this.colors, () => (this.target = null));
	}

	closeMenu(): boolean {
		const wasOpen = this.menu.isOpen();
		this.menu.close();
		this.target = null;
		return wasOpen;
	}

	update(update: ViewUpdate): void {
		// 메뉴가 스스로 고친 글은 "입력"으로 보지 않는다.
		if (update.transactions.some((tr) => tr.isUserEvent("easy-markdown"))) return;
		if (this.target && update.docChanged) this.target.openerPos = update.changes.mapPos(this.target.openerPos, 1);
		if (this.target?.typed) this.followTyped(update);
		else if (this.target && (update.docChanged || update.selectionSet)) this.closeMenu();
		if (!this.target) this.watchTyping(update);
	}

	destroy(): void {
		this.menu.close();
	}

	// 기호 하나를 막 쳤으면(여는 기호) 메뉴를 띄운다.
	private watchTyping(update: ViewUpdate): void {
		if (!update.transactions.some(isTyping)) return;
		const state = update.state;
		if (!isLivePreview(state) || !state.selection.main.empty) return;
		const head = state.selection.main.head;
		const line = state.doc.lineAt(head);
		const found = delimiterBefore(line.text, head - line.from);
		if (!found || !this.isOn(found.kind) || !canOpenAt(line.text, found.from) || closesMark(line.text, head - line.from, found.kind)) return;
		if (inCode(state, line.from + found.from)) return;
		// 문서가 바뀐 그 자리에서 바로 메뉴 DOM을 재면 좌표가 아직 옛것이라 한 박자 늦춘다.
		const openerPos = line.from + found.from;
		window.setTimeout(() => {
			if (this.view.state.sliceDoc(openerPos, openerPos + 2) !== line.text.slice(found.from, found.from + 2)) return;
			this.openMenu(openerPos, 2, found.kind, true);
		}, 0);
	}

	// 기호를 쳐서 연 메뉴: 고르지 않고 닫는 기호까지 치면 기본색을 넣는다.
	// 여는 기호 바로 뒤에 띄어쓰기를 치거나(정말!! 다음), 줄을 벗어나면 꾸밈이 아니었던 것으로 본다.
	private followTyped(update: ViewUpdate): void {
		const target = this.target!;
		const state = update.state;
		const kind = target.kind as MarkKind;
		const opener = state.sliceDoc(target.openerPos, target.openerPos + 2);
		const head = state.selection.main.head;
		const line = state.doc.lineAt(target.openerPos);
		const afterOpener = target.openerPos + 2;
		if (opener !== line.text.slice(target.openerPos - line.from, target.openerPos - line.from + 2) || !opener || head < afterOpener || head > line.to || !state.selection.main.empty) {
			this.closeMenu();
			return;
		}
		if (!update.transactions.some(isTyping)) return;
		if (/^\s/.test(state.sliceDoc(afterOpener, afterOpener + 1))) {
			this.closeMenu();
			return;
		}
		const closing = delimiterBefore(line.text, head - line.from);
		if (closing && closing.kind === kind && line.from + closing.from > afterOpener) {
			const def = this.colors.defaultColor(kind);
			const pos = target.openerPos;
			this.closeMenu();
			if (def) window.setTimeout(() => setColorAt(this.view, pos, 2, def.hex), 0);
		}
	}
}

export function easyInputExtension(colors: EasyColors, isOn: IsFeatureOn) {
	const plugin = ViewPlugin.define((view) => new EasyInput(view, colors, isOn));
	return { plugin, extension: [plugin] };
}
