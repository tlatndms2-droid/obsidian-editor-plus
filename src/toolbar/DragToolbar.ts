import { Extension, Prec } from "@codemirror/state";
import { EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view";
import { Editor, Notice, setIcon, setTooltip } from "obsidian";
import { frameInTop, topDocument, toTopCoords } from "../easy/input";
import type EditorPlusPlugin from "../main";
import { AddToolModal } from "./AddToolModal";
import { runCommand } from "./commands";
import { Box, placeDragToolbar, placeWithMenu } from "./dragPlacement";
import { renderToolbar } from "./render";
import { layerOf } from "./layer";
import { usesWord, wordAt } from "./wordTarget";

// Claudian 질문 칸. 선택 위에 뜨는 position:fixed 요소다.
const CLAUDIAN_BAR_SELECTOR = ".cs-quote-bar:not([hidden])";
// 우리가 띄우는 색 메뉴도 .menu라서 뺀다.
const CONTEXT_MENU_SELECTOR = ".menu:not(.ep-color-popup):not(.ep-em-menu)";
// 우클릭 메뉴는 맞춤법 확인을 거쳐 조금 늦게 뜬다. 이만큼 기다린다.
const CONTEXT_MENU_WAIT_MS = 1000;
const HIDDEN_CLASS = "is-hidden";

// 글을 고르고 마우스(또는 Shift)를 놓으면 선택 아래에 뜨는 툴바 (UI 문서 09쪽)
// Esc를 Obsidian 편집기 키보다 먼저 받아야 선택이 접히지 않아서 가장 높은 우선순위로 넣는다.
export function registerDragToolbar(plugin: EditorPlusPlugin): void {
	const viewPlugin = dragToolbarPlugin(plugin);
	plugin.registerEditorExtension(Prec.highest(viewPlugin));
	plugin.addCommand({
		id: "open-cursor-toolbar",
		name: "커서 자리에 툴바 열기",
		hotkeys: [{ modifiers: ["Mod", "Shift"], key: "E" }],
		editorCallback: (editor: Editor) => {
			if (!plugin.settings.toolbarEnabled.drag) {
				new Notice("드래그 툴바가 꺼져 있어요. 설정 › editor-plus › 툴바에서 켤 수 있어요.");
				return;
			}
			if (plugin.settings.toolbars.drag.length === 0) {
				new Notice("드래그 툴바에 도구가 없어요. 설정 › editor-plus › 툴바에서 넣어 주세요.");
				return;
			}
			const view = (editor as unknown as { cm?: EditorView }).cm;
			view?.plugin(viewPlugin)?.summon();
		},
	});
}

function dragToolbarPlugin(plugin: EditorPlusPlugin) {
	return ViewPlugin.fromClass(
		class {
			private el: HTMLElement;
			private bar: HTMLElement;
			// 떠 있어야 하는 상태. 선택이 화면 밖이면 shown이어도 잠시 숨긴다.
			private shown = false;
			private pointerDown = false;
			// 툴바 버튼으로 명령을 실행하는 중. 그 명령의 글 바꿈은 "입력"으로 보지 않는다.
			private running = false;
			// 단축키·우클릭으로 불러냄. 고른 글이 없어도 떠 있는다.
			private summoned = false;
			// 우클릭으로 불러낸 자리(바깥 창 좌표). 스크롤하기 전까지 그 자리에 둔다.
			private menuSpot: { line: Box; menu: Box } | null = null;
			private menuEl: HTMLElement | null = null;
			private menuObserver: MutationObserver | null = null;
			private stopListening: (() => void) | null = null;
			private cardFrame = 0;
			private doc: Document;
			private offToolbarsChange: () => void;

			constructor(private view: EditorView) {
				this.doc = view.dom.ownerDocument;
				this.el = this.doc.body.createDiv({ cls: ["ep-drag-toolbar", HIDDEN_CLASS] });
				this.bar = this.el.createDiv();
				// 버튼을 눌러도 편집기 포커스와 선택이 그대로 남게 한다.
				this.el.addEventListener("mousedown", (evt) => evt.preventDefault());
				this.render();

				view.scrollDOM.addEventListener("scroll", this.onScroll);
				this.doc.defaultView?.addEventListener("resize", this.onScroll);
				this.offToolbarsChange = plugin.onToolbarsChange((toolbarId) => {
					if (toolbarId !== "drag") return;
					this.render();
					if (this.shown) this.show();
				});
			}

			update(update: ViewUpdate): void {
				if (!this.shown) return;
				const typed = !this.running && update.transactions.some((tr) => tr.isUserEvent("input") || tr.isUserEvent("delete"));
				let cursorMoved = this.summoned && !this.running && !update.startState.selection.eq(update.state.selection);
				// 빠르게 우클릭하면 커서가 옮겨진 것이 contextmenu보다 늦게 온다. 메뉴가 닫히기 전의 커서 이동은 그 우클릭 때문이라 닫지 않는다.
				if (this.withMenu()) {
					this.summoned = update.state.selection.main.empty;
					cursorMoved = false;
				}
				if (typed || cursorMoved || (update.state.selection.main.empty && !this.summoned)) {
					this.hide();
					return;
				}
				if (update.focusChanged && !update.view.hasFocus) {
					this.hideIfFocusLeft();
					return;
				}
				if (update.docChanged || update.selectionSet || update.geometryChanged || update.viewportChanged) {
					this.reposition();
				}
			}

			destroy(): void {
				this.hide();
				this.pointerDown = false;
				this.view.scrollDOM.removeEventListener("scroll", this.onScroll);
				this.doc.defaultView?.removeEventListener("resize", this.onScroll);
				this.offToolbarsChange();
				this.el.remove();
			}

			onMouseDown(evt: MouseEvent): void {
				// 끄는 동안은 띄우지 않는다. 놓을 때(onMouseUp) 다시 본다. 우클릭은 onContextMenu가 맡는다.
				this.pointerDown = evt.button !== 2;
				this.hide();
				// 캔버스 카드 편집기는 만들어진 뒤에 iframe으로 옮겨져서, 누른 때의 문서에서 들어야 놓는 것을 받는다.
				if (this.pointerDown) this.view.dom.ownerDocument.addEventListener("mouseup", this.onMouseUp, { capture: true, once: true });
			}

			// Esc: 툴바만 닫고 선택은 남긴다. Obsidian이 Esc로 선택을 접지 않게 이 키는 여기서 끝낸다.
			onKeyDown(evt: KeyboardEvent): boolean {
				if (evt.key !== "Escape" || !this.shown) return false;
				this.hide();
				evt.preventDefault();
				evt.stopPropagation();
				return true;
			}

			// Obsidian 메뉴는 그대로 뜨게 두고 툴바만 같이 띄운다.
			onContextMenu(evt: MouseEvent): void {
				const spot: Box = { left: evt.clientX, top: evt.clientY, right: evt.clientX, bottom: evt.clientY };
				const pos = this.view.posAtCoords({ x: evt.clientX, y: evt.clientY }, false);
				this.summon({ line: this.toTop(this.view.coordsAtPos(pos) ?? spot), menu: this.toTop(spot) });
				if (this.shown) this.waitForMenu();
			}

			// 고른 글이 없어도 커서 자리에 띄운다. 드래그로 뜬 것과 달리 바깥을 누르면 닫는다.
			summon(menuSpot: { line: Box; menu: Box } | null = null): void {
				this.hide();
				this.summoned = this.view.state.selection.main.empty;
				this.menuSpot = menuSpot;
				this.show();
				if (this.shown) this.listenOutside();
			}

			// 메뉴 크기를 알아야 겹치지 않게 놓을 수 있다.
			private waitForMenu(): void {
				const body = topDocument(this.view).body;
				const observer = new MutationObserver(() => {
					const menu = body.querySelector<HTMLElement>(`:scope > ${CONTEXT_MENU_SELECTOR}`);
					if (!menu) return;
					observer.disconnect();
					this.menuEl = menu;
					this.reposition();
				});
				observer.observe(body, { childList: true });
				this.menuObserver = observer;
				window.setTimeout(() => observer.disconnect(), CONTEXT_MENU_WAIT_MS);
			}

			// 우클릭으로 불러냈고 그 메뉴가 아직 안 떴거나 떠 있다.
			private withMenu(): boolean {
				return this.menuSpot !== null && this.menuEl?.isConnected !== false;
			}

			private listenOutside(): void {
				// 캔버스 카드 편집기는 iframe 안이라 안쪽과 바깥쪽 창을 모두 듣는다.
				const docs = [...new Set([topDocument(this.view), this.view.dom.ownerDocument])];
				const onPointerDown = (evt: PointerEvent) => {
					const target = evt.target as HTMLElement;
					if (this.el.contains(target)) return;
					// 색 목록과 묶음 메뉴는 툴바의 일부다. 우클릭 메뉴에서 고르면 툴바는 할 일이 끝났다.
					if (target.closest?.(".menu") && !this.menuEl?.isConnected) return;
					this.hide();
				};
				// 우클릭 메뉴가 Esc를 가져가면 편집기까지 오지 않아서 창 단계에서 받는다.
				const onKeyDown = (evt: KeyboardEvent) => {
					if (evt.key === "Escape" && this.menuEl?.isConnected) this.hide();
				};
				for (const doc of docs) {
					doc.addEventListener("pointerdown", onPointerDown, true);
					doc.defaultView?.addEventListener("keydown", onKeyDown, true);
				}
				this.stopListening = () => {
					for (const doc of docs) {
						doc.removeEventListener("pointerdown", onPointerDown, true);
						doc.defaultView?.removeEventListener("keydown", onKeyDown, true);
					}
				};
			}

			onKeyUp(evt: KeyboardEvent): void {
				if (evt.key === "Shift") this.show();
			}

			private onMouseUp = (): void => {
				if (!this.pointerDown) return;
				this.pointerDown = false;
				this.show();
			};

			private onScroll = (): void => {
				this.menuSpot = null;
				if (this.shown) this.reposition();
			};

			private render(): void {
				const items = plugin.settings.toolbars.drag;
				renderToolbar(this.bar, plugin.app, items, {
					onRun: (item) => this.run(item.commandId),
				});
				const add = this.bar.createEl("button", { cls: "ep-tb-button ep-tb-add clickable-icon", attr: { "aria-label": "도구 추가" } });
				setIcon(add.createSpan({ cls: "ep-tb-icon" }), "plus");
				setTooltip(add, "도구 추가", { delay: 500 });
				add.addEventListener("click", () => new AddToolModal(plugin.app, plugin, "drag").open());
			}

			// 굵게처럼 선택을 감싸는 명령도 입력 이벤트로 들어온다. 버튼을 누른 뒤에는 툴바가 남아야 한다 (09쪽 3).
			private run(commandId: string): void {
				this.running = true;
				try {
					if (this.summoned && usesWord(commandId)) this.selectWord();
					runCommand(plugin.app, commandId);
				} finally {
					this.running = false;
				}
			}

			// 미리 골라 두면 이어서 치는 글자나 붙여넣기가 단어를 지우므로, 도구를 누른 때에 고른다.
			private selectWord(): void {
				const word = this.wordAtCursor();
				if (!word) return;
				this.view.dispatch({ selection: { anchor: word.from, head: word.to } });
				// 이제 고른 글이 있으니 드래그로 뜬 툴바와 똑같이 다룬다.
				this.summoned = false;
			}

			private wordAtCursor(): { from: number; to: number } | null {
				const { state } = this.view;
				const line = state.doc.lineAt(state.selection.main.head);
				const word = wordAt(line.text, state.selection.main.head - line.from);
				return word && { from: line.from + word.from, to: line.from + word.to };
			}

			private show(): void {
				const usable = plugin.settings.toolbarEnabled.drag && plugin.settings.toolbars.drag.length > 0;
				if (!usable || (this.view.state.selection.main.empty && !this.summoned)) {
					this.hide();
					return;
				}
				this.shown = true;
				this.reposition();
				this.followCard();
			}

			// 캔버스를 옮기거나 확대해도 카드 안 편집기에는 아무 이벤트가 오지 않아서, 떠 있는 동안 카드 자리를 직접 본다.
			private followCard(): void {
				window.cancelAnimationFrame(this.cardFrame);
				const card = this.view.dom.ownerDocument.defaultView?.frameElement;
				if (!card) return;
				let last = card.getBoundingClientRect();
				const check = () => {
					const now = card.getBoundingClientRect();
					if (now.left !== last.left || now.top !== last.top || now.width !== last.width) this.onScroll();
					last = now;
					this.cardFrame = window.requestAnimationFrame(check);
				};
				this.cardFrame = window.requestAnimationFrame(check);
			}

			private hide(): void {
				this.shown = false;
				window.cancelAnimationFrame(this.cardFrame);
				this.summoned = false;
				this.menuSpot = null;
				this.menuEl = null;
				this.menuObserver?.disconnect();
				this.stopListening?.();
				this.stopListening = null;
				this.el.addClass(HIDDEN_CLASS);
			}

			// 바깥을 누르면 사라지지만, 툴바의 묶음 메뉴로 포커스가 옮겨 간 것은 바깥이 아니다.
			private hideIfFocusLeft(): void {
				window.setTimeout(() => {
					// 우클릭 메뉴는 창 포커스가 빠져도 남아 있으니 툴바도 같이 남긴다.
					if (this.withMenu()) return;
					const active = this.doc.activeElement;
					if (this.view.hasFocus || (active && (this.el.contains(active) || active.closest(".menu")))) return;
					this.hide();
				}, 0);
			}

			private reposition(): void {
				this.view.requestMeasure({
					key: this,
					read: (view) => {
						const doc = topDocument(view);
						if (this.el.ownerDocument !== doc) doc.body.appendChild(this.el);
						const layer = layerOf(frameInTop(view));
						const size = { width: this.el.offsetWidth, height: this.el.offsetHeight };
						const claudian = this.doc.querySelector<HTMLElement>(CLAUDIAN_BAR_SELECTOR);
						const aboveReserve = claudian ? claudian.offsetHeight : 0;
						const windowBox: Box = { left: 0, top: 0, right: doc.documentElement.clientWidth, bottom: doc.documentElement.clientHeight };

						if (this.menuSpot) {
							if (this.menuEl?.isConnected) this.menuSpot.menu = toBox(this.menuEl.getBoundingClientRect());
							return { visible: true as const, layer, flipped: false, ...placeWithMenu({ ...this.menuSpot, bounds: windowBox, ...size, aboveReserve }) };
						}

						const { from, to } = (this.summoned && this.wordAtCursor()) || view.state.selection.main;
						const start = view.coordsAtPos(from, 1);
						const end = view.coordsAtPos(to, -1);
						if (!start || !end) return null;
						const editorBox = toBox(view.scrollDOM.getBoundingClientRect());
						const inFrame = view.dom.ownerDocument !== doc;
						// 카드는 툴바보다 좁을 수 있어서 카드 밖으로 나가도 둔다. 대신 카드 안에서 밀려난 글은 여기서 거른다.
						if (inFrame && (end.bottom < editorBox.top || start.top > editorBox.bottom)) return null;
						const placement = placeDragToolbar({
							start: this.toTop(start),
							end: this.toTop(end),
							bounds: inFrame ? windowBox : editorBox,
							...size,
							aboveReserve,
						});
						return { ...placement, layer };
					},
					write: (placement) => {
						if (!this.shown || !placement || !placement.visible) {
							this.el.addClass(HIDDEN_CLASS);
							return;
						}
						this.el.style.setProperty("--ep-editor-layer", String(placement.layer));
						this.el.style.left = `${Math.round(placement.left)}px`;
						this.el.style.top = `${Math.round(placement.top)}px`;
						this.el.toggleClass("is-flipped", placement.flipped);
						this.el.removeClass(HIDDEN_CLASS);
					},
				});
			}

			// 편집기 안 좌표 → 툴바가 놓이는 바깥 창 좌표. 캔버스 카드에서만 달라진다.
			private toTop(box: Box): Box {
				const a = toTopCoords(this.view, box.left, box.top);
				const b = toTopCoords(this.view, box.right, box.bottom);
				return { left: a.x, top: a.y, right: b.x, bottom: b.y };
			}
		},
		{
			eventHandlers: {
				mousedown(evt) {
					this.onMouseDown(evt);
				},
				contextmenu(evt) {
					this.onContextMenu(evt);
				},
				keydown(evt) {
					return this.onKeyDown(evt);
				},
				keyup(evt) {
					this.onKeyUp(evt);
				},
			},
		},
	);
}

function toBox(rect: DOMRect): Box {
	return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
}
