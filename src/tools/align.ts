import { Editor, editorLivePreviewField, MarkdownPostProcessorContext, Plugin } from "obsidian";
import { RangeSetBuilder } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view";
import type { GroupTool } from "../toolbar/model";
import { Align, alignMarkRange, ALIGNS, readAlign, setAlign } from "./alignText";
import { readLines, replaceLineRanges, selectedLineRanges } from "./editLines";

const LABELS: Record<Align, string> = { left: "왼쪽", center: "가운데", right: "오른쪽", justify: "양쪽" };
const ICONS: Record<Align, string> = { left: "align-left", center: "align-center", right: "align-right", justify: "align-justify" };

export function alignCommandId(align: Align): string {
	return `editor-plus:align-${align}`;
}

// UI 문서 11쪽 1): 툴바에 넣는 "정렬 ▾" 묶음의 기본 구성
export function createAlignGroup(): GroupTool {
	return {
		type: "group",
		icon: ICONS.left,
		name: "정렬",
		items: ALIGNS.map((align) => ({ type: "command" as const, commandId: alignCommandId(align), name: LABELS[align], icon: ICONS[align] })),
	};
}

export function registerAlign(plugin: Plugin): void {
	for (const align of ALIGNS) {
		plugin.addCommand({
			id: `align-${align}`,
			name: `문단 정렬: ${LABELS[align]}`,
			icon: ICONS[align],
			editorCallback: (editor) => applyAlign(editor, align),
		});
	}
	plugin.registerEditorExtension(alignDecorations);
	plugin.registerMarkdownPostProcessor(alignReadingView);
}

// 고른 줄마다(선택이 없으면 커서 줄) 줄 끝 표기를 붙이거나 바꾸거나 뺀다.
function applyAlign(editor: Editor, align: Align): void {
	const edits = selectedLineRanges(editor).map((range) => ({
		range,
		lines: readLines(editor, range).map((line) => setAlign(line, align)),
	}));
	replaceLineRanges(editor, edits);
}

// 라이브 프리뷰: 줄을 정렬하고, 커서가 그 줄에 없을 때 표기를 숨긴다. 소스 모드는 표기를 그대로 둔다.
function buildDecorations(view: EditorView): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	if (!view.state.field(editorLivePreviewField, false)) return builder.finish();
	const selection = view.state.selection;
	for (const { from, to } of view.visibleRanges) {
		for (let pos = from; pos <= to; ) {
			const line = view.state.doc.lineAt(pos);
			const mark = alignMarkRange(line.text);
			if (mark) {
				builder.add(line.from, line.from, Decoration.line({ class: `ep-align-${readAlign(line.text)}` }));
				const cursorOnLine = selection.ranges.some((r) => r.from <= line.to && r.to >= line.from);
				if (!cursorOnLine) builder.add(line.from + mark.from, line.from + mark.to, Decoration.replace({}));
			}
			pos = line.to + 1;
		}
	}
	return builder.finish();
}

const alignDecorations = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;
		constructor(view: EditorView) {
			this.decorations = buildDecorations(view);
		}
		update(update: ViewUpdate): void {
			const modeChanged =
				update.startState.field(editorLivePreviewField, false) !== update.state.field(editorLivePreviewField, false);
			if (update.docChanged || update.viewportChanged || update.selectionSet || modeChanged) {
				this.decorations = buildDecorations(update.view);
			}
		}
	},
	{ decorations: (v) => v.decorations },
);

// 읽기 모드는 %%…%%를 지운 뒤 그리므로 원문 줄(getSectionInfo)에서 표기를 읽는다.
function alignReadingView(el: HTMLElement, ctx: MarkdownPostProcessorContext): void {
	const info = ctx.getSectionInfo(el);
	if (!info) return;
	const lines = info.text.split("\n").slice(info.lineStart, info.lineEnd + 1);
	const align = lines.map(readAlign).find((a) => a !== "left");
	if (align) el.addClass(`ep-align-${align}`);
}
