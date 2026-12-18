import { App, Notice } from "obsidian";
import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";

// app.commands, app.plugins, app.internalPlugins는 공개 API가 아니다. 쓰는 곳을 이 파일 한 곳에 모은다.
interface RawCommand {
	id: string;
	name: string;
	icon?: string;
}

interface PrivateApp {
	commands?: {
		commands?: Record<string, RawCommand>;
		executeCommandById?: (id: string) => boolean;
	};
	plugins?: { manifests?: Record<string, { name: string }> };
}

export interface CommandInfo {
	id: string;
	// 플러그인 이름 머리말("Daily notes: ")을 뺀 이름
	name: string;
	icon?: string;
	// 어느 플러그인 명령인지. Obsidian 자체 명령은 "Obsidian"
	source: string;
}

function privateApp(app: App): PrivateApp {
	return app as unknown as PrivateApp;
}

function sourceOf(app: App, id: string): string {
	const pluginId = id.split(":")[0];
	const manifest = privateApp(app).plugins?.manifests?.[pluginId];
	return manifest ? manifest.name : "Obsidian";
}

function shortName(raw: RawCommand, source: string): string {
	const prefix = `${source}: `;
	return raw.name.startsWith(prefix) ? raw.name.slice(prefix.length) : raw.name;
}

function toInfo(app: App, raw: RawCommand): CommandInfo {
	const source = sourceOf(app, raw.id);
	return { id: raw.id, name: shortName(raw, source), icon: raw.icon, source };
}

export function listCommands(app: App): CommandInfo[] {
	const commands = privateApp(app).commands?.commands;
	if (!commands) {
		new Notice("editor-plus: 명령 목록을 읽을 수 없어요.");
		return [];
	}
	return Object.values(commands)
		.map((raw) => toInfo(app, raw))
		.sort((a, b) => a.name.localeCompare(b.name));
}

export function findCommand(app: App, id: string): CommandInfo | undefined {
	const raw = privateApp(app).commands?.commands?.[id];
	return raw ? toInfo(app, raw) : undefined;
}

export function runCommand(app: App, id: string): void {
	const run = privateApp(app).commands?.executeCommandById;
	if (!run || !findCommand(app, id)) {
		new Notice(`editor-plus: 명령을 찾을 수 없어요 (${id}). 플러그인이 꺼졌을 수 있어요.`);
		return;
	}
	run.call(privateApp(app).commands, id);
}

// 켜짐 상태(UI 문서 08쪽 1번): 커서 자리의 문법 트리 토큰으로 정한다.
// Obsidian 트리는 "em_strong"처럼 토큰을 _로 이어 붙인 이름을 쓰고, 줄 단위 토큰(HyperMD-*·목록 기호)은 줄 머리 노드에 있다.
const ACTIVE_TOKEN_BY_COMMAND: Record<string, string> = {
	"editor:toggle-bold": "strong",
	"editor:toggle-italics": "em",
	"editor:toggle-strikethrough": "strikethrough",
	"editor:toggle-highlight": "highlight",
	"editor:toggle-code": "inline-code",
	"editor:toggle-bullet-list": "formatting-list-ul",
	"editor:toggle-numbered-list": "formatting-list-ol",
	"editor:toggle-checklist-status": "HyperMD-task-line",
	"editor:toggle-blockquote": "HyperMD-quote",
	"editor:set-heading-1": "HyperMD-header-1",
	"editor:set-heading-2": "HyperMD-header-2",
	"editor:set-heading-3": "HyperMD-header-3",
	"editor:set-heading-4": "HyperMD-header-4",
	"editor:set-heading-5": "HyperMD-header-5",
	"editor:set-heading-6": "HyperMD-header-6",
};

function isLineToken(token: string): boolean {
	return token.startsWith("HyperMD-") || token.startsWith("formatting-list-");
}

// 커서 바로 왼쪽 글자(줄 머리면 오른쪽 글자)의 서식을 본다. 이어 쓰면 붙을 서식과 같게 하려는 것.
// 선택이 있으면 선택 첫 글자의 서식을 본다.
export function activeTokensAt(state: EditorState): Set<string> {
	const range = state.selection.main;
	const line = state.doc.lineAt(range.from);
	const probe = range.empty ? Math.max(range.from - 1, line.from) : range.from;
	const tokens = new Set<string>();
	syntaxTree(state).iterate({
		from: line.from,
		to: line.to,
		enter: (node) => {
			for (const token of node.name.split("_")) {
				if (isLineToken(token) || (node.from <= probe && probe < node.to)) tokens.add(token);
			}
		},
	});
	return tokens;
}

export function isCommandActive(commandId: string, tokens: Set<string>): boolean {
	const token = ACTIVE_TOKEN_BY_COMMAND[commandId];
	return token !== undefined && tokens.has(token);
}
