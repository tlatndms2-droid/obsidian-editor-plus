import type { EditorView } from "@codemirror/view";
import { Editor, Hotkey, Notice } from "obsidian";
import type EditorPlusPlugin from "../main";
import type { Settings } from "../settings/data";
import { easyInputExtension, EasyColors } from "./input";
import { DotKind, livePreviewExtension } from "./live";
import { muteObsidianHighlightSuggest } from "./obsidianHighlightSuggest";
import { processReading } from "./reading";
import { applyColor, convertLegacyNote, findMarkAround, MarkKind, wrapMark } from "./syntax";

// Easy Markdown: 색 꾸밈(글자색·하이라이트·밑줄), 윗주, 툴팁, 진행 막대 (PLAN.md 9단계).
// 편집 화면·읽기 모드·캔버스 카드 모두 같은 표기를 그린다.

const HALF_CLASS = "ep-em-hl-half";

// 하이라이트 모양(배경 전체/아래 절반)은 body 클래스로 정한다. 노트를 다시 그릴 필요가 없다.
export function applyEasyMarkdownLook(settings: Settings, body: HTMLElement): void {
	body.toggleClass(HALF_CLASS, settings.easyMarkdown.highlightStyle === "half");
}

export function clearEasyMarkdownLook(body: HTMLElement): void {
	body.removeClass(HALF_CLASS);
}

const hotkey = (key: string, shift = true): Hotkey[] => [{ modifiers: shift ? ["Mod", "Shift"] : ["Mod"], key }];

export function registerEasyMarkdown(plugin: EditorPlusPlugin): void {
	const colors: EasyColors = {
		palette: () => plugin.settings.colors,
		defaultColor: (kind: DotKind) => {
			if (kind === "ruby" || kind === "tooltip") return null;
			const { colors: list, lastColor } = plugin.settings;
			return list.find((c) => c.id === lastColor[kind]) ?? list[0] ?? null;
		},
	};
	const input = easyInputExtension(colors);
	const openMenu = (view: EditorView, openerPos: number, openerLength: number, kind: DotKind) =>
		view.plugin(input.plugin)?.openMenu(openerPos, openerLength, kind);

	plugin.registerEditorExtension([livePreviewExtension(openMenu), input.extension]);
	plugin.registerMarkdownPostProcessor((el) => processReading(el));
	// 하이라이트 색은 editor-plus 색 메뉴가 고르므로, Obsidian 자체 하이라이트 색 제안은 켜져 있는 동안 막는다.
	// workspace.editorSuggest는 공개 API가 아니어서 타입이 없다.
	const editorSuggest = (plugin.app.workspace as unknown as { editorSuggest?: { suggests?: object[] } }).editorSuggest;
	plugin.register(muteObsidianHighlightSuggest(editorSuggest?.suggests));

	const viewOf = (editor: Editor) => (editor as unknown as { cm?: EditorView }).cm ?? null;
	const markCommand = (id: string, name: string, kind: MarkKind, keys: Hotkey[]) =>
		plugin.addCommand({
			id,
			name: `Easy Markdown · ${name}`,
			hotkeys: keys,
			editorCallback: (editor) => {
				const view = viewOf(editor);
				if (view) wrapWithColor(view, kind, colors, openMenu);
			},
		});
	markCommand("easy-text-color", "글자색", "fg", hotkey("C"));
	markCommand("easy-highlight", "하이라이트", "hl", hotkey("H"));
	markCommand("easy-underline", "밑줄", "ul", hotkey("U", false));

	const wordCommand = (id: string, name: string, kind: "ruby" | "tooltip", key: string) =>
		plugin.addCommand({
			id,
			name: `Easy Markdown · ${name}`,
			hotkeys: hotkey(key),
			editorCallback: (editor) => {
				const view = viewOf(editor);
				if (view) wrapWord(view, kind, openMenu);
			},
		});
	wordCommand("easy-ruby", "윗주", "ruby", "R");
	wordCommand("easy-tooltip", "툴팁", "tooltip", "D");

	plugin.addCommand({
		id: "easy-progress",
		name: "Easy Markdown · 진행 막대",
		hotkeys: hotkey("B"),
		editorCallback: (editor) => {
			const view = viewOf(editor);
			if (view) insertProgress(view);
		},
	});

	plugin.addCommand({
		id: "easy-convert-legacy",
		name: "Easy Markdown · 이 노트의 예전 표기를 새 표기로 바꾸기",
		editorCallback: (editor) => {
			const view = viewOf(editor);
			if (view) convertNote(view);
		},
	});
}

type OpenMenu = (view: EditorView, openerPos: number, openerLength: number, kind: DotKind) => void;

// 문서를 고친 뒤 화면이 새 글로 그려지고 나서 메뉴를 띄운다.
function openMenuSoon(view: EditorView, openMenu: OpenMenu, openerPos: number, openerLength: number, kind: DotKind): void {
	window.setTimeout(() => openMenu(view, openerPos, openerLength, kind), 0);
}

// 고른 글이 있으면 기본색으로 감싸고, 없으면 빈 기호 한 쌍을 넣고 그 사이에 커서. 그다음 색 메뉴.
function wrapWithColor(view: EditorView, kind: MarkKind, colors: EasyColors, openMenu: OpenMenu): void {
	const def = colors.defaultColor(kind);
	if (!def) {
		new Notice("색 목록이 비어 있어요. 설정 › editor-plus › 색에서 먼저 등록해 주세요.");
		return;
	}
	const { from, to, empty } = view.state.selection.main;
	const line = view.state.doc.lineAt(from);
	if (to > line.to) {
		new Notice("한 줄 안의 글을 골라 주세요.");
		return;
	}
	// 이미 그 꾸밈 안이면 색만 다시 고른다.
	const existing = findMarkAround(line.text, from - line.from, to - line.from, kind);
	if (existing && !existing.legacy) {
		openMenuSoon(view, openMenu, line.from + existing.from, 2, kind);
		return;
	}
	if (empty) {
		const insert = wrapMark(kind, def.hex, "");
		const cursor = from + insert.length - 2;
		view.dispatch({ changes: { from, insert }, selection: { anchor: cursor }, userEvent: "easy-markdown.wrap" });
		openMenuSoon(view, openMenu, from, 2, kind);
		return;
	}
	const change = applyColor(line.text, from - line.from, to - line.from, kind, def.hex);
	if (!change) {
		new Notice("이 글은 감쌀 수 없어요(같은 기호가 들어 있어요).");
		return;
	}
	view.dispatch({
		changes: { from: line.from + change.from, to: line.from + change.to, insert: change.insert },
		selection: { anchor: line.from + change.selectFrom, head: line.from + change.selectTo },
		userEvent: "easy-markdown.wrap",
	});
	openMenuSoon(view, openMenu, line.from + change.from, 2, kind);
}

// 윗주 {단어|뜻}, 툴팁 {단어?설명}. 고른 글이 있으면 단어로 쓰고 커서를 뜻 자리에 둔다.
function wrapWord(view: EditorView, kind: "ruby" | "tooltip", openMenu: OpenMenu): void {
	const { from, to } = view.state.selection.main;
	const word = view.state.sliceDoc(from, to);
	if (/[\n{}|?]/.test(word)) {
		new Notice("줄바꿈이나 { } | ? 가 없는 글을 골라 주세요.");
		return;
	}
	const sep = kind === "ruby" ? "|" : "?";
	const insert = `{${word}${sep}}`;
	const cursor = word ? from + insert.length - 1 : from + 1;
	view.dispatch({ changes: { from, to, insert }, selection: { anchor: cursor }, userEvent: "easy-markdown.wrap" });
	openMenuSoon(view, openMenu, from, 1, kind);
}

// {70%}: 고른 글이 숫자면 그 값, 아니면 0. 숫자를 골라 두어 바로 고쳐 쓰게 한다.
function insertProgress(view: EditorView): void {
	const { from, to } = view.state.selection.main;
	const picked = view.state.sliceDoc(from, to);
	const digits = /^\d{1,3}$/.test(picked) ? String(Math.min(100, parseInt(picked, 10))) : "0";
	view.dispatch({
		changes: { from, to, insert: `{${digits}%}` },
		selection: { anchor: from + 1, head: from + 1 + digits.length },
		userEvent: "easy-markdown.wrap",
	});
}

function convertNote(view: EditorView): void {
	const before = view.state.doc.toString();
	const after = convertLegacyNote(before);
	if (after === before) {
		new Notice("바꿀 예전 표기가 없어요.");
		return;
	}
	// 바뀐 부분만 고쳐서 커서 자리와 되돌리기(Ctrl+Z 한 번)를 지킨다.
	let start = 0;
	while (start < before.length && before[start] === after[start]) start++;
	let endBefore = before.length;
	let endAfter = after.length;
	while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
		endBefore--;
		endAfter--;
	}
	view.dispatch({ changes: { from: start, to: endBefore, insert: after.slice(start, endAfter) }, userEvent: "easy-markdown.convert" });
	new Notice("예전 표기를 새 표기로 바꿨어요.");
}
