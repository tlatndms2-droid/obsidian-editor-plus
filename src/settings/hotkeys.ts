import { App, Hotkey, Keymap, Modifier, Notice, Platform, Scope } from "obsidian";
import { listCommands } from "../toolbar/commands";

// Obsidian 설정 › 단축키와 같은 값을 읽고 쓴다. app.hotkeyManager는 공개 API가 아니라 이 파일 한 곳에 모은다.
interface HotkeyManager {
	getHotkeys(id: string): Hotkey[] | undefined;
	getDefaultHotkeys(id: string): Hotkey[] | undefined;
	setHotkeys(id: string, hotkeys: Hotkey[]): void;
	removeHotkeys(id: string): void;
	save(): Promise<void>;
}

const METHODS = ["getHotkeys", "getDefaultHotkeys", "setHotkeys", "removeHotkeys", "save"] as const;
const MODIFIER_ORDER = ["Mod", "Ctrl", "Meta", "Alt", "Shift"];
const MODIFIER_KEYS = ["Control", "Shift", "Alt", "Meta"];

export function hotkeyManagerOf(app: App): HotkeyManager | null {
	const manager = (app as unknown as { hotkeyManager?: Partial<HotkeyManager> }).hotkeyManager;
	return manager && METHODS.every((name) => typeof manager[name] === "function") ? (manager as HotkeyManager) : null;
}

export function hotkeyText(hotkey: Hotkey): string {
	const names: Record<string, string> = {
		Mod: Platform.isMacOS ? "Cmd" : "Ctrl",
		Ctrl: "Ctrl",
		Meta: Platform.isMacOS ? "Cmd" : "Win",
		Alt: Platform.isMacOS ? "Option" : "Alt",
		Shift: "Shift",
	};
	const modifiers = [...hotkey.modifiers].sort((a, b) => MODIFIER_ORDER.indexOf(a) - MODIFIER_ORDER.indexOf(b)).map((m) => names[m]);
	const key = hotkey.key.length === 1 ? hotkey.key.toUpperCase() : hotkey.key;
	return [...modifiers, key === " " ? "Space" : key].join("+");
}

export function hotkeysOf(app: App, commandId: string): Hotkey[] {
	const manager = hotkeyManagerOf(app);
	return manager?.getHotkeys(commandId) ?? manager?.getDefaultHotkeys(commandId) ?? [];
}

export function isDefaultHotkey(app: App, commandId: string): boolean {
	return hotkeyManagerOf(app)?.getHotkeys(commandId) === undefined;
}

// null이면 기본값으로, 빈 배열이면 단축키 없음.
export function saveHotkeys(app: App, commandId: string, hotkeys: Hotkey[] | null): void {
	const manager = hotkeyManagerOf(app);
	if (!manager) return;
	if (hotkeys) manager.setHotkeys(commandId, hotkeys);
	else manager.removeHotkeys(commandId);
	manager.save().catch((error) => {
		console.error("editor-plus: 단축키 저장 실패", error);
		new Notice("editor-plus: 단축키를 저장하지 못했어요.");
	});
}

// 같은 키를 쓰는 다른 명령들. 예: Obsidian "굵게"
export function hotkeyConflicts(app: App, commandId: string): string[] {
	const mine = new Set(hotkeysOf(app, commandId).map(hotkeyText));
	if (mine.size === 0) return [];
	return listCommands(app)
		.filter((command) => command.id !== commandId && hotkeysOf(app, command.id).some((h) => mine.has(hotkeyText(h))))
		.map((command) => `${command.source} "${command.name}"`);
}

export type RecordResult = Hotkey | "cancel" | "needs-modifier";

// 다음에 누르는 키를 받는다. Obsidian 단축키가 먼저 실행되지 않게 Scope로 가로챈다. 돌려준 함수로 그만둔다.
export function recordHotkey(app: App, onResult: (result: RecordResult) => void): () => void {
	const scope = new Scope();
	scope.register(null, null, (evt) => {
		if (!MODIFIER_KEYS.includes(evt.key)) onResult(toHotkey(evt));
		evt.stopPropagation();
		return false;
	});
	app.keymap.pushScope(scope);
	return () => app.keymap.popScope(scope);
}

function toHotkey(evt: KeyboardEvent): RecordResult {
	const modifiers: Modifier[] = [];
	if (Keymap.isModifier(evt, "Mod")) modifiers.push("Mod");
	if (Platform.isMacOS && evt.ctrlKey) modifiers.push("Ctrl");
	if (!Platform.isMacOS && evt.metaKey) modifiers.push("Meta");
	if (evt.altKey) modifiers.push("Alt");
	if (evt.shiftKey) modifiers.push("Shift");
	if (evt.key === "Escape" && modifiers.length === 0) return "cancel";
	const isFunctionKey = /^F\d{1,2}$/.test(evt.key);
	if (!isFunctionKey && modifiers.every((m) => m === "Shift")) return "needs-modifier";
	// 한글 입력 상태에서도 같은 키로 읽히도록 글자·숫자는 자판 위치를 쓴다.
	const typed = /^(?:Key|Digit)(.)$/.exec(evt.code);
	return { modifiers, key: typed ? typed[1] : evt.key };
}
