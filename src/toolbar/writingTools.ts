import { HIGHLIGHT_COLOR_COMMAND, TEXT_COLOR_COMMAND, UNDERLINE_COLOR_COMMAND } from "./model";

// 도구 추가 창의 "작성 도구" 탭에 나오는 도구. 이름과 아이콘은 여기 적은 것을 쓴다.
export interface WritingTool {
	commandId: string;
	name: string;
	icon: string;
}

const tool = (name: string, icon: string, commandId: string): WritingTool => ({ name, icon, commandId });

export const WRITING_TOOL_GROUPS: { name: string; tools: WritingTool[] }[] = [
	{
		name: "글자",
		tools: [
			tool("굵게", "bold", "editor:toggle-bold"),
			tool("기울임", "italic", "editor:toggle-italics"),
			tool("취소선", "strikethrough", "editor:toggle-strikethrough"),
			tool("코드", "code-2", "editor:toggle-code"),
			tool("수식", "sigma", "editor:toggle-inline-math"),
			tool("서식 지우기", "eraser", "editor:clear-formatting"),
		],
	},
	{
		name: "색과 꾸밈",
		tools: [
			tool("글자색", "baseline", TEXT_COLOR_COMMAND),
			tool("하이라이트", "highlighter", HIGHLIGHT_COLOR_COMMAND),
			tool("밑줄", "underline", UNDERLINE_COLOR_COMMAND),
			tool("윗주", "a-large-small", "editor-plus:easy-ruby"),
			tool("툴팁", "message-square", "editor-plus:easy-tooltip"),
			tool("진행 막대", "percent", "editor-plus:easy-progress"),
		],
	},
	{
		name: "제목",
		tools: [
			tool("제목 1", "heading-1", "editor:set-heading-1"),
			tool("제목 2", "heading-2", "editor:set-heading-2"),
			tool("제목 3", "heading-3", "editor:set-heading-3"),
			tool("제목 4", "heading-4", "editor:set-heading-4"),
			tool("제목 5", "heading-5", "editor:set-heading-5"),
			tool("제목 6", "heading-6", "editor:set-heading-6"),
			tool("제목 빼기", "heading", "editor:set-heading-0"),
		],
	},
	{
		name: "목록",
		tools: [
			tool("목록", "list", "editor:toggle-bullet-list"),
			tool("번호 목록", "list-ordered", "editor:toggle-numbered-list"),
			tool("할 일", "check-square", "editor:toggle-checklist-status"),
			tool("목록 전환", "list-checks", "editor-plus:list-cycle"),
			tool("들여쓰기", "indent", "editor:indent-list"),
			tool("내어쓰기", "outdent", "editor:unindent-list"),
			tool("번호 1. 2. 3.", "list-ordered", "editor-plus:number-style-decimal"),
			tool("번호 a. b. c.", "list-ordered", "editor-plus:number-style-lower-alpha"),
			tool("번호 i. ii. iii.", "list-ordered", "editor-plus:number-style-lower-roman"),
			tool("번호 A. B. C.", "list-ordered", "editor-plus:number-style-upper-alpha"),
		],
	},
	{
		name: "문단",
		tools: [
			tool("왼쪽 정렬", "align-left", "editor-plus:align-left"),
			tool("가운데 정렬", "align-center", "editor-plus:align-center"),
			tool("오른쪽 정렬", "align-right", "editor-plus:align-right"),
			tool("양쪽 정렬", "align-justify", "editor-plus:align-justify"),
			tool("인용", "quote", "editor:toggle-blockquote"),
			tool("콜아웃", "message-square-quote", "editor:insert-callout"),
			tool("가로줄", "minus", "editor:insert-horizontal-rule"),
		],
	},
	{
		name: "넣기",
		tools: [
			tool("링크", "link", "editor:insert-link"),
			tool("내부 링크", "brackets", "editor:insert-wikilink"),
			tool("임베드", "sticky-note", "editor:insert-embed"),
			tool("태그", "tag", "editor:insert-tag"),
			tool("표", "table", "editor:insert-table"),
			tool("코드 블록", "code", "editor:insert-codeblock"),
			tool("수식 블록", "sigma-square", "editor:insert-mathblock"),
			tool("각주", "file-signature", "editor:insert-footnote"),
			tool("첨부 파일", "paperclip", "editor:attach-file"),
		],
	},
];
