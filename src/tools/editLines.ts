import type { Editor } from "obsidian";

export interface LineRange {
	from: number;
	to: number;
}

// 선택마다 걸친 줄 범위. 선택 끝이 다음 줄 맨 앞(ch 0)이면 그 줄은 고르지 않은 것으로 본다.
export function selectedLineRanges(editor: Editor): LineRange[] {
	return editor.listSelections().map((sel) => {
		const [start, end] = sel.anchor.line < sel.head.line || (sel.anchor.line === sel.head.line && sel.anchor.ch <= sel.head.ch)
			? [sel.anchor, sel.head]
			: [sel.head, sel.anchor];
		const to = end.line > start.line && end.ch === 0 ? end.line - 1 : end.line;
		return { from: start.line, to };
	});
}

export function hasSelection(editor: Editor): boolean {
	return editor.listSelections().some((sel) => sel.anchor.line !== sel.head.line || sel.anchor.ch !== sel.head.ch);
}

export function readLines(editor: Editor, range: LineRange): string[] {
	const lines: string[] = [];
	for (let i = range.from; i <= range.to; i++) lines.push(editor.getLine(i));
	return lines;
}

// 여러 범위를 한 번에 바꿔 되돌리기(Ctrl+Z) 한 번으로 돌아가게 한다. 바뀌지 않은 범위는 넣지 않는다.
export function replaceLineRanges(editor: Editor, edits: { range: LineRange; lines: string[] }[]): void {
	const changes = edits
		.filter(({ range, lines }) => readLines(editor, range).join("\n") !== lines.join("\n"))
		.map(({ range, lines }) => ({
			from: { line: range.from, ch: 0 },
			to: { line: range.to, ch: editor.getLine(range.to).length },
			text: lines.join("\n"),
		}));
	if (changes.length > 0) editor.transaction({ changes });
}
