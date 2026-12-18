import { Editor, Plugin } from "obsidian";
import { hasSelection, readLines, replaceLineRanges, selectedLineRanges } from "./editLines";
import { cycleLines, findListBlock } from "./listCycleText";

export const LIST_CYCLE_COMMAND = "editor-plus:list-cycle";

// 명령이라 툴바에 넣을 수도, Obsidian 단축키 설정에서 키를 붙일 수도 있다 (UI 문서 11쪽).
export function registerListCycle(plugin: Plugin): void {
	plugin.addCommand({
		id: "list-cycle",
		name: "목록 전환 · • → 1. → ☐",
		icon: "list-checks",
		editorCallback: (editor) => cycleList(editor),
	});
}

// 고른 줄이 있으면 그 줄들, 없으면 커서가 있는 목록 전체를 다음 종류로 바꾼다.
function cycleList(editor: Editor): void {
	const ranges = hasSelection(editor)
		? selectedLineRanges(editor)
		: [findListBlock(readLines(editor, { from: 0, to: editor.lineCount() - 1 }), editor.getCursor("head").line)];
	replaceLineRanges(
		editor,
		ranges.map((range) => ({ range, lines: cycleLines(readLines(editor, range)) })),
	);
}
