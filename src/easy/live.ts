import { syntaxTree } from "@codemirror/language";
import { EditorState, Range, StateEffect } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate, WidgetType } from "@codemirror/view";
import { editorLivePreviewField } from "obsidian";
import type { IsFeatureOn } from "./features";
import { EasyWidget } from "./inlineEdit";
import { EasyNode, MarkKind, parseLine } from "./syntax";

// 편집 화면(라이브 프리뷰)에 Easy Markdown 꾸밈을 그린다. 소스 모드는 글 그대로 둔다.
// 커서가 꾸밈에 닿지 않으면 기호를 숨기고, 닿으면 기호를 보이되 "#hex:"는 ● 하나로 보인다.

export type DotKind = MarkKind | "ruby" | "tooltip";

// ●을 눌렀을 때. 꾸밈의 여는 기호 자리(문서 위치)와 길이를 넘긴다.
export type DotClickHandler = (view: EditorView, openerPos: number, openerLength: number, kind: DotKind) => void;

export function isLivePreview(state: EditorState): boolean {
	return state.field(editorLivePreviewField, false) === true;
}

// 코드·수식·앞머리 안은 건드리지 않는다.
export function inCode(state: EditorState, pos: number): boolean {
	for (let node: { type: { name: string }; parent: unknown } | null = syntaxTree(state).resolveInner(pos, 1); node; node = node.parent as typeof node) {
		if (/code|math|frontmatter/i.test(node.type.name)) return true;
	}
	return false;
}

class DotWidget extends WidgetType {
	constructor(
		private color: string,
		private openerLength: number,
		private kind: DotKind,
		private onClick: DotClickHandler,
	) {
		super();
	}

	eq(other: DotWidget): boolean {
		return other.color === this.color && other.kind === this.kind;
	}

	toDOM(view: EditorView): HTMLElement {
		const dot = document.createElement("span");
		dot.className = "ep-em-dot";
		dot.style.setProperty("--ep-em-dot", this.color);
		dot.setAttribute("aria-label", "색 고르기");
		dot.addEventListener("mousedown", (evt) => {
			evt.preventDefault();
			evt.stopPropagation();
			const colorFrom = view.posAtDOM(dot);
			this.onClick(view, colorFrom - this.openerLength, this.openerLength, this.kind);
		});
		return dot;
	}

	ignoreEvent(): boolean {
		return true;
	}
}

export function markClass(kind: MarkKind, half: boolean): string {
	return `ep-em ep-em-${kind}${half ? " ep-em-half" : ""}`;
}

// 기능을 켜고 끈 뒤 열린 편집기를 다시 그리게 한다.
const refreshEffect = StateEffect.define<null>();
const openViews = new Set<EditorView>();

export function refreshLivePreview(): void {
	for (const view of openViews) view.dispatch({ effects: refreshEffect.of(null) });
}

function decorate(view: EditorView, onDot: DotClickHandler, isOn: IsFeatureOn): DecorationSet {
	const state = view.state;
	if (!isLivePreview(state)) return Decoration.none;
	const ranges = state.selection.ranges;
	const decos: Range<Decoration>[] = [];
	for (const { from, to } of view.visibleRanges) {
		for (let pos = from; pos <= to; ) {
			const line = state.doc.lineAt(pos);
			for (const node of parseLine(line.text)) addNode(node, line.from);
			pos = line.to + 1;
		}
	}

	function addNode(node: EasyNode, base: number): void {
		if (!isOn(node.type === "mark" ? node.kind : node.type)) return;
		const from = base + node.from;
		const to = base + node.to;
		if (inCode(state, from)) return;
		const touching = ranges.some((r) => r.from <= to && r.to >= from);
		if (node.type === "mark") {
			const textFrom = base + node.textFrom;
			const textTo = base + node.textTo;
			decos.push(Decoration.mark({ class: markClass(node.kind, node.half), attributes: { style: `--ep-em:${node.color}` } }).range(from, to));
			if (!touching) {
				decos.push(Decoration.replace({}).range(from, textFrom));
				if (textTo < to) decos.push(Decoration.replace({}).range(textTo, to));
			} else if (!node.legacy) {
				decos.push(Decoration.replace({ widget: new DotWidget(node.color, 2, node.kind, onDot) }).range(base + node.colorFrom, base + node.colorTo));
			}
			return;
		}
		// 위젯은 커서가 안쪽에 들어왔을 때만 원문을 보인다. 끝에 붙은 커서까지 치면 다 쓰고 나온 뒤에도 원문이 보인다.
		const inside = ranges.some((r) => r.from < to && r.to > from);
		if (!inside) {
			decos.push(Decoration.replace({ widget: new EasyWidget(node) }).range(from, to));
		} else if (node.type !== "progress" && node.color) {
			decos.push(Decoration.replace({ widget: new DotWidget(node.color, 1, node.type, onDot) }).range(base + node.colorFrom, base + node.colorTo));
		}
	}

	return Decoration.set(decos, true);
}

export function livePreviewExtension(onDot: DotClickHandler, isOn: IsFeatureOn) {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(private view: EditorView) {
				openViews.add(view);
				this.decorations = decorate(view, onDot, isOn);
			}
			update(update: ViewUpdate) {
				const modeChanged = isLivePreview(update.startState) !== isLivePreview(update.state);
				const refreshed = update.transactions.some((tr) => tr.effects.some((e) => e.is(refreshEffect)));
				if (update.docChanged || update.viewportChanged || update.selectionSet || modeChanged || refreshed) {
					this.decorations = decorate(update.view, onDot, isOn);
				}
			}
			destroy() {
				openViews.delete(this.view);
			}
		},
		{ decorations: (v) => v.decorations },
	);
}
