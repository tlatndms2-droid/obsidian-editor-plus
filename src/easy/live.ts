import { syntaxTree } from "@codemirror/language";
import type { EditorState, Range } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate, WidgetType } from "@codemirror/view";
import { editorLivePreviewField } from "obsidian";
import { EasyNode, MarkKind, parseLine, WidgetNode } from "./syntax";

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

// 윗주·툴팁·진행 막대. 누르면 그 안으로 커서를 넣어 원문을 보인다.
class EasyWidget extends WidgetType {
	constructor(private node: WidgetNode) {
		super();
	}

	eq(other: EasyWidget): boolean {
		return JSON.stringify({ ...other.node, from: 0, to: 0 }) === JSON.stringify({ ...this.node, from: 0, to: 0 });
	}

	toDOM(view: EditorView): HTMLElement {
		const el = renderWidget(this.node, document);
		el.addEventListener("mousedown", (evt) => {
			evt.preventDefault();
			const pos = view.posAtDOM(el);
			view.dispatch({ selection: { anchor: pos + 1 } });
			view.focus();
		});
		return el;
	}

	ignoreEvent(): boolean {
		return true;
	}
}

// 읽기 모드와 같이 쓰는 모양.
export function renderWidget(node: WidgetNode, doc: Document): HTMLElement {
	if (node.type === "progress") {
		const wrap = doc.createElement("span");
		wrap.className = "ep-em-progress";
		const bar = wrap.appendChild(doc.createElement("span"));
		bar.className = "ep-em-bar";
		const fill = bar.appendChild(doc.createElement("span"));
		fill.className = "ep-em-fill";
		fill.style.width = `${node.value}%`;
		const num = wrap.appendChild(doc.createElement("span"));
		num.className = "ep-em-num";
		num.textContent = `${node.value}%`;
		return wrap;
	}
	if (node.type === "ruby") {
		const ruby = doc.createElement("ruby");
		ruby.className = "ep-em-ruby";
		if (node.color) ruby.style.setProperty("--ep-em", node.color);
		ruby.appendChild(doc.createTextNode(node.word));
		ruby.appendChild(doc.createElement("rt")).textContent = node.note;
		return ruby;
	}
	const wrap = doc.createElement("span");
	wrap.className = "ep-em-tip";
	if (node.color) wrap.style.setProperty("--ep-em", node.color);
	wrap.appendChild(doc.createElement("span")).textContent = node.word;
	const bubble = wrap.appendChild(doc.createElement("span"));
	bubble.className = "ep-em-tip-bubble";
	bubble.textContent = node.note;
	return wrap;
}

export function markClass(kind: MarkKind, half: boolean): string {
	return `ep-em ep-em-${kind}${half ? " ep-em-half" : ""}`;
}

function decorate(view: EditorView, onDot: DotClickHandler): DecorationSet {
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
		if (!touching) {
			decos.push(Decoration.replace({ widget: new EasyWidget(node) }).range(from, to));
		} else if (node.type !== "progress" && node.color) {
			decos.push(Decoration.replace({ widget: new DotWidget(node.color, 1, node.type, onDot) }).range(base + node.colorFrom, base + node.colorTo));
		}
	}

	return Decoration.set(decos, true);
}

export function livePreviewExtension(onDot: DotClickHandler) {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(view: EditorView) {
				this.decorations = decorate(view, onDot);
			}
			update(update: ViewUpdate) {
				const modeChanged = isLivePreview(update.startState) !== isLivePreview(update.state);
				if (update.docChanged || update.viewportChanged || update.selectionSet || modeChanged) {
					this.decorations = decorate(update.view, onDot);
				}
			}
		},
		{ decorations: (v) => v.decorations },
	);
}
