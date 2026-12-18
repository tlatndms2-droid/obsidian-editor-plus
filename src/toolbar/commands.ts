import { App, Notice } from "obsidian";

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
