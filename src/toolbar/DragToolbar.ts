import { Extension, Prec } from "@codemirror/state";
import { EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view";
import { setIcon, setTooltip } from "obsidian";
import type EditorPlusPlugin from "../main";
import { AddToolModal } from "./AddToolModal";
import { runCommand } from "./commands";
import { Box, placeDragToolbar } from "./dragPlacement";
import { renderToolbar } from "./render";

// Claudian 질문 칸. 선택 위에 뜨는 position:fixed 요소다.
const CLAUDIAN_BAR_SELECTOR = ".cs-quote-bar:not([hidden])";
const HIDDEN_CLASS = "is-hidden";

// 글을 고르고 마우스(또는 Shift)를 놓으면 선택 아래에 뜨는 툴바 (UI 문서 09쪽)
// Esc를 Obsidian 편집기 키보다 먼저 받아야 선택이 접히지 않아서 가장 높은 우선순위로 넣는다.
export function dragToolbarExtension(plugin: EditorPlusPlugin): Extension {
	return Prec.highest(dragToolbarPlugin(plugin));
}

function dragToolbarPlugin(plugin: EditorPlusPlugin): Extension {
	return ViewPlugin.fromClass(
		class {
			private el: HTMLElement;
			private bar: HTMLElement;
			// 떠 있어야 하는 상태. 선택이 화면 밖이면 shown이어도 잠시 숨긴다.
			private shown = false;
			private pointerDown = false;
			// 툴바 버튼으로 명령을 실행하는 중. 그 명령의 글 바꿈은 "입력"으로 보지 않는다.
			private running = false;
			private doc: Document;
			private offToolbarsChange: () => void;
			private offBrushChange: () => void;

			constructor(private view: EditorView) {
				this.doc = view.dom.ownerDocument;
				this.el = this.doc.body.createDiv({ cls: ["ep-drag-toolbar", HIDDEN_CLASS] });
				this.bar = this.el.createDiv();
				// 버튼을 눌러도 편집기 포커스와 선택이 그대로 남게 한다.
				this.el.addEventListener("mousedown", (evt) => evt.preventDefault());
				this.render();

				this.doc.addEventListener("mouseup", this.onMouseUp, true);
				view.scrollDOM.addEventListener("scroll", this.onScroll);
				this.doc.defaultView?.addEventListener("resize", this.onScroll);
				this.offToolbarsChange = plugin.onToolbarsChange((toolbarId) => {
					if (toolbarId !== "drag") return;
					this.render();
					if (this.shown) this.show();
				});
				// 서식 브러시가 켜지면 고르는 대로 바로 칠하므로 드래그 툴바는 비킨다(UI 문서 10쪽).
				this.offBrushChange = plugin.colorTools.onBrushChange((brush) => {
					if (brush) this.hide();
				});
			}

			update(update: ViewUpdate): void {
				if (!this.shown) return;
				const typed = !this.running && update.transactions.some((tr) => tr.isUserEvent("input") || tr.isUserEvent("delete"));
				if (typed || update.state.selection.main.empty) {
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
				this.doc.removeEventListener("mouseup", this.onMouseUp, true);
				this.view.scrollDOM.removeEventListener("scroll", this.onScroll);
				this.doc.defaultView?.removeEventListener("resize", this.onScroll);
				this.offToolbarsChange();
				this.offBrushChange();
				this.el.remove();
			}

			onMouseDown(): void {
				// 끄는 동안은 띄우지 않는다. 놓을 때(onMouseUp) 다시 본다.
				this.pointerDown = true;
				this.hide();
			}

			// Esc: 툴바만 닫고 선택은 남긴다. Obsidian이 Esc로 선택을 접지 않게 이 키는 여기서 끝낸다.
			onKeyDown(evt: KeyboardEvent): boolean {
				if (evt.key !== "Escape" || !this.shown) return false;
				this.hide();
				evt.preventDefault();
				evt.stopPropagation();
				return true;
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
					runCommand(plugin.app, commandId);
				} finally {
					this.running = false;
				}
			}

			private show(): void {
				const hasTools = plugin.settings.toolbars.drag.length > 0;
				if (!hasTools || plugin.isBrushOn() || this.view.state.selection.main.empty) {
					this.hide();
					return;
				}
				this.shown = true;
				this.reposition();
			}

			private hide(): void {
				this.shown = false;
				this.el.addClass(HIDDEN_CLASS);
			}

			// 바깥을 누르면 사라지지만, 툴바의 묶음 메뉴로 포커스가 옮겨 간 것은 바깥이 아니다.
			private hideIfFocusLeft(): void {
				window.setTimeout(() => {
					const active = this.doc.activeElement;
					if (this.view.hasFocus || (active && (this.el.contains(active) || active.closest(".menu")))) return;
					this.hide();
				}, 0);
			}

			private reposition(): void {
				this.view.requestMeasure({
					key: this,
					read: (view) => {
						const { from, to } = view.state.selection.main;
						const start = view.coordsAtPos(from, 1);
						const end = view.coordsAtPos(to, -1);
						if (!start || !end) return null;
						const claudian = this.doc.querySelector<HTMLElement>(CLAUDIAN_BAR_SELECTOR);
						return placeDragToolbar({
							start,
							end,
							bounds: toBox(view.scrollDOM.getBoundingClientRect()),
							width: this.el.offsetWidth,
							height: this.el.offsetHeight,
							aboveReserve: claudian ? claudian.offsetHeight : 0,
						});
					},
					write: (placement) => {
						if (!this.shown || !placement || !placement.visible) {
							this.el.addClass(HIDDEN_CLASS);
							return;
						}
						this.el.style.left = `${Math.round(placement.left)}px`;
						this.el.style.top = `${Math.round(placement.top)}px`;
						this.el.toggleClass("is-flipped", placement.flipped);
						this.el.removeClass(HIDDEN_CLASS);
					},
				});
			}
		},
		{
			eventHandlers: {
				mousedown() {
					this.onMouseDown();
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
