// 목록 키보드 동작(UI 문서 12쪽). outliner 플러그인 대신 맡는다.
// Obsidian 기본 키보다 먼저 받도록 Prec.high로 단다. 목록이 아니면 false를 돌려 기본 동작에 맡긴다.
import { foldedRanges, foldEffect, unfoldEffect } from "@codemirror/language";
import { EditorSelection, EditorState, Extension, Prec, Text, Transaction } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import {
	clampCursor,
	enterAction,
	findItem,
	indentItem,
	itemContentSpan,
	LineEdit,
	moveItem,
	outdentItem,
	Pos,
	Span,
	wholeListSpan,
} from "./listOps";

function docLines(doc: Text): string[] {
	return doc.toString().split("\n");
}

function headPos(state: EditorState): Pos {
	const head = state.selection.main.head;
	const line = state.doc.lineAt(head);
	return { line: line.number - 1, ch: head - line.from };
}

function offset(doc: Text, pos: Pos): number {
	return doc.line(pos.line + 1).from + pos.ch;
}

function applyEdit(view: EditorView, edit: LineEdit | null, userEvent: string): boolean {
	if (!edit) return false;
	const doc = view.state.doc;
	const from = doc.line(edit.from + 1).from;
	const to = doc.line(edit.to).to;
	const insert = edit.newLines.join("\n");
	const cursorLineStart = edit.newLines.slice(0, edit.cursor.line - edit.from).reduce((n, l) => n + l.length + 1, from);
	view.dispatch({
		changes: { from, to, insert },
		selection: EditorSelection.cursor(cursorLineStart + edit.cursor.ch),
		scrollIntoView: true,
		userEvent,
	});
	return true;
}

// 커서가 목록 안에 있을 때만 쓰는 들여쓰기 단위. Obsidian 설정(탭 쓰기, 탭 크기)을 따른다.
function indentUnit(getConfig: (key: string) => unknown): string {
	if (getConfig("useTab") !== false) return "\t";
	const size = Number(getConfig("tabSize")) || 4;
	return " ".repeat(size);
}

function lineRangeOf(state: EditorState, lineNo: number): { from: number; to: number } | null {
	const item = findItem(docLines(state.doc), lineNo);
	if (!item || item.end <= item.start + 1) return null;
	return { from: state.doc.line(item.start + 1).to, to: state.doc.line(item.end).to };
}

function isFolded(state: EditorState, lineNo: number): boolean {
	const lineEnd = state.doc.line(lineNo + 1).to;
	let folded = false;
	foldedRanges(state).between(lineEnd, lineEnd, (from) => {
		if (from === lineEnd) folded = true;
	});
	return folded;
}

function fold(view: EditorView): boolean {
	const lineNo = headPos(view.state).line;
	const item = findItem(docLines(view.state.doc), lineNo);
	if (!item) return false;
	const range = lineRangeOf(view.state, item.start);
	if (range && !isFolded(view.state, item.start)) view.dispatch({ effects: foldEffect.of(range) });
	return true;
}

function unfold(view: EditorView): boolean {
	const lineNo = headPos(view.state).line;
	const item = findItem(docLines(view.state.doc), lineNo);
	if (!item) return false;
	const lineEnd = view.state.doc.line(item.start + 1).to;
	const effects: ReturnType<typeof unfoldEffect.of>[] = [];
	foldedRanges(view.state).between(lineEnd, lineEnd, (from, to) => {
		if (from === lineEnd) effects.push(unfoldEffect.of({ from, to }));
	});
	if (effects.length > 0) view.dispatch({ effects });
	return true;
}

function sameSpan(state: EditorState, span: Span): boolean {
	const { from, to } = state.selection.main;
	return from === offset(state.doc, span.from) && to === offset(state.doc, span.to);
}

function selectSpan(view: EditorView, span: Span): void {
	view.dispatch({ selection: EditorSelection.range(offset(view.state.doc, span.from), offset(view.state.doc, span.to)) });
}

// 한 번은 지금 항목, 두 번은 목록 전체, 세 번째는 기본(문서 전체)에 맡긴다.
function selectAll(view: EditorView): boolean {
	const lines = docLines(view.state.doc);
	const lineNo = headPos(view.state).line;
	const item = itemContentSpan(lines, lineNo);
	const list = wholeListSpan(lines, lineNo);
	if (!item || !list) return false;
	if (sameSpan(view.state, list)) return false;
	if (sameSpan(view.state, item)) selectSpan(view, list);
	else selectSpan(view, item);
	return true;
}

// 여러 커서나 선택이 있으면 목록 동작 대신 기본 동작을 쓴다.
function singleCursor(view: EditorView): boolean {
	return view.state.selection.ranges.length === 1 && view.state.selection.main.empty;
}

// Obsidian의 Home 명령은 "select" 표시 없이 화면 따라가기만 붙여 커서를 옮기므로 그것도 커서 이동으로 본다.
function isCursorMove(tr: Transaction): boolean {
	if (tr.isUserEvent("select")) return true;
	return tr.annotation(Transaction.userEvent) === undefined && tr.scrollIntoView;
}

// 키보드·마우스로 커서만 옮길 때 글머리 안에 들어가지 않게 한다.
const keepCursorAfterBullet = EditorState.transactionFilter.of((tr) => {
	if (tr.docChanged || !tr.selection || !isCursorMove(tr)) return tr;
	const sel = tr.selection;
	if (sel.ranges.length !== 1 || !sel.main.empty) return tr;
	const doc = tr.startState.doc;
	const head = sel.main.head;
	const line = doc.lineAt(head);
	const prevHead = tr.startState.selection.main.head;
	const prevLine = doc.lineAt(prevHead);
	const target = clampCursor(
		docLines(doc),
		{ line: line.number - 1, ch: head - line.from },
		{ line: prevLine.number - 1, ch: prevHead - prevLine.from },
	);
	if (!target) return tr;
	return [tr, { selection: EditorSelection.cursor(offset(doc, target)), sequential: true }];
});

export function outlinerExtension(getConfig: (key: string) => unknown): Extension {
	const lines = (view: EditorView) => docLines(view.state.doc);
	return [
		Prec.high(
			keymap.of([
				{
					key: "Tab",
					run: (v) => singleCursor(v) && applyEdit(v, indentItem(lines(v), headPos(v.state), indentUnit(getConfig)), "input.indent"),
				},
				{
					key: "Shift-Tab",
					run: (v) => singleCursor(v) && applyEdit(v, outdentItem(lines(v), headPos(v.state)), "input.indent"),
				},
				{ key: "Mod-Shift-ArrowUp", run: (v) => singleCursor(v) && applyEdit(v, moveItem(lines(v), headPos(v.state), "up"), "move.line") },
				{ key: "Mod-Shift-ArrowDown", run: (v) => singleCursor(v) && applyEdit(v, moveItem(lines(v), headPos(v.state), "down"), "move.line") },
				{ key: "Mod-ArrowUp", run: (v) => singleCursor(v) && fold(v) },
				{ key: "Mod-ArrowDown", run: (v) => singleCursor(v) && unfold(v) },
				{
					key: "Enter",
					run: (v) => {
						// 한글 조합 중 Enter는 조합을 끝내는 키라 건드리지 않는다.
						if (v.composing || !singleCursor(v)) return false;
						const pos = headPos(v.state);
						return applyEdit(v, enterAction(lines(v), pos, isFolded(v.state, pos.line)), "input");
					},
				},
				{ key: "Mod-a", run: selectAll },
			]),
		),
		keepCursorAfterBullet,
	];
}
