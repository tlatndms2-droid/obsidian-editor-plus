import { Editor, editorLivePreviewField, Notice, Plugin } from "obsidian";
import { Prec, RangeSetBuilder } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, keymap, ViewPlugin, ViewUpdate } from "@codemirror/view";
import type { GroupTool } from "../toolbar/model";
import { readLines } from "./editLines";
import {
	continueItem,
	htmlListType,
	markerValue,
	NUMBER_STYLES,
	NumberStyle,
	parseLetterItem,
	restyleList,
	styleOfBlock,
} from "./numberStyleText";

export function numberStyleCommandId(style: NumberStyle): string {
	return `editor-plus:number-style-${style}`;
}

// UI 문서 11쪽 3): "번호 스타일 ▾" 묶음의 기본 구성
export function createNumberStyleGroup(): GroupTool {
	return {
		type: "group",
		icon: "list-ordered",
		name: "번호 스타일",
		items: NUMBER_STYLES.map(({ style, label }) => ({ type: "command" as const, commandId: numberStyleCommandId(style), name: label, icon: "list-ordered" })),
	};
}

export function registerNumberStyle(plugin: Plugin): void {
	for (const { style, label } of NUMBER_STYLES) {
		plugin.addCommand({
			id: `number-style-${style}`,
			name: `번호 스타일: ${label}`,
			icon: "list-ordered",
			editorCallback: (editor) => applyNumberStyle(editor, style),
		});
	}
	plugin.registerEditorExtension([Prec.high(keymap.of([{ key: "Enter", run: continueLetterList }])), letterListDecorations]);
	plugin.registerMarkdownPostProcessor(letterListReadingView);
}

// 커서가 있는 번호 목록 전체를 새 스타일로 바꾼다. 노트 글자가 1. → a. 처럼 실제로 바뀐다.
function applyNumberStyle(editor: Editor, style: NumberStyle): void {
	const all = readLines(editor, { from: 0, to: editor.lineCount() - 1 });
	const result = restyleList(all, editor.getCursor("head").line, style);
	if (!result) {
		new Notice("번호 목록 안에 커서를 두고 골라 주세요.");
		return;
	}
	const to = result.from + result.lines.length - 1;
	editor.transaction({
		changes: [{ from: { line: result.from, ch: 0 }, to: { line: to, ch: editor.getLine(to).length }, text: result.lines.join("\n") }],
	});
}

// a. i. A. 항목에서 Enter: 다음 번호로 이어 쓰고, 빈 항목이면 목록을 끝낸다. 그 밖에는 Obsidian 기본 Enter.
function continueLetterList(view: EditorView): boolean {
	const state = view.state;
	const range = state.selection.main;
	if (state.selection.ranges.length > 1) return false;
	const line = state.doc.lineAt(range.head);
	const item = parseLetterItem(line.text);
	if (!item) return false;
	// 번호 앞이나 번호 안에서 누른 Enter는 그냥 줄바꿈으로 둔다.
	if (range.from - line.from < item.indent.length + item.marker.length + 1) return false;

	const lines = state.doc.toString().split("\n");
	const result = continueItem(lines, line.number - 1);
	if (!result) return false;
	if (result.kind === "end") {
		view.dispatch({ changes: { from: line.from, to: line.to, insert: result.text }, selection: { anchor: line.from + result.text.length }, userEvent: "input" });
		return true;
	}
	const insert = `\n${result.text}`;
	const renumber = result.renumber.map((r) => {
		const target = state.doc.line(r.line + 1);
		const at = target.from + /^\s*/.exec(target.text)![0].length;
		return { from: at, to: at + r.marker.length, insert: r.newMarker };
	});
	view.dispatch({
		changes: [{ from: range.from, to: range.to, insert }, ...renumber],
		selection: { anchor: range.from + insert.length },
		scrollIntoView: true,
		userEvent: "input",
	});
	return true;
}

// 라이브 프리뷰에서 a. i. A. 줄을 목록처럼 그린다(번호 색, 줄이 넘치면 내용에 맞춰 들여쓰기).
function buildDecorations(view: EditorView): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	if (!view.state.field(editorLivePreviewField, false)) return builder.finish();
	for (const { from, to } of view.visibleRanges) {
		for (let pos = from; pos <= to; ) {
			const line = view.state.doc.lineAt(pos);
			const item = parseLetterItem(line.text);
			if (item) {
				const markerFrom = line.from + item.indent.length;
				builder.add(line.from, line.from, Decoration.line({ class: "ep-letter-item" }));
				builder.add(markerFrom, markerFrom + item.marker.length + 1, Decoration.mark({ class: "ep-letter-marker" }));
			}
			pos = line.to + 1;
		}
	}
	return builder.finish();
}

const letterListDecorations = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;
		constructor(view: EditorView) {
			this.decorations = buildDecorations(view);
		}
		update(update: ViewUpdate): void {
			const modeChanged =
				update.startState.field(editorLivePreviewField, false) !== update.state.field(editorLivePreviewField, false);
			if (update.docChanged || update.viewportChanged || modeChanged) this.decorations = buildDecorations(update.view);
		}
	},
	{ decorations: (v) => v.decorations },
);

// 읽기 모드: "a. 사과<br>b. 배"로 그려진 문단을 <ol type="a">로 바꾼다. 모든 줄이 글자 항목일 때만.
function letterListReadingView(el: HTMLElement): void {
	for (const p of Array.from(el.querySelectorAll("p"))) {
		const list = paragraphToList(p);
		if (list) p.replaceWith(list);
	}
}

function splitAtBreaks(p: HTMLElement): Node[][] {
	const rows: Node[][] = [[]];
	for (const node of Array.from(p.childNodes)) {
		if (node.nodeName === "BR") rows.push([]);
		else rows[rows.length - 1].push(node);
	}
	// 줄바꿈 뒤 글자 노드는 "\n"으로 시작하므로 앞 공백을 지운다.
	for (const row of rows) {
		const first = row[0];
		if (first?.nodeType === Node.TEXT_NODE) first.textContent = (first.textContent ?? "").replace(/^\s+/, "");
	}
	return rows;
}

function paragraphToList(p: HTMLElement): HTMLElement | null {
	const rows = splitAtBreaks(p);
	const markers: string[] = [];
	for (const row of rows) {
		const first = row[0];
		if (first?.nodeType !== Node.TEXT_NODE) return null;
		const item = parseLetterItem(first.textContent ?? "");
		if (!item || item.indent !== "") return null;
		markers.push(item.marker);
	}
	const style = styleOfBlock(markers);
	const ol = createEl("ol", { cls: ["ep-letter-list", `ep-${style}`], attr: { type: htmlListType(style) } });
	const start = markerValue(markers[0], style);
	if (start !== 1) ol.setAttr("start", String(start));
	rows.forEach((row, i) => {
		const li = ol.createEl("li");
		const first = row[0];
		first.textContent = (first.textContent ?? "").slice(markers[i].length + 1).replace(/^ /, "");
		for (const node of row) li.appendChild(node);
	});
	return ol;
}
