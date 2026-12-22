import type { ToolItem } from "../settings/data";

export type ToolbarId = "top" | "drag";
export type CommandTool = Extract<ToolItem, { type: "command" }>;
export type GroupTool = Extract<ToolItem, { type: "group" }>;

// 맨 위 목록의 자리 [i], 또는 묶음 i 안의 자리 [i, j]. 묶음 안에 묶음은 두지 않는다.
export type ItemPath = [number] | [number, number];

export interface DropTarget {
	path: ItemPath;
	position: "before" | "after" | "inside";
}

export const TOOLBAR_LABELS: Record<ToolbarId, string> = {
	top: "위 고정 툴바",
	drag: "드래그 툴바",
};

// 5단계에서 editor-plus가 만들 색 도구 명령. 그전까지는 "없는 명령"으로 보인다.
export const TEXT_COLOR_COMMAND = "editor-plus:text-color";
export const HIGHLIGHT_COLOR_COMMAND = "editor-plus:highlight-color";
// 9단계: 밑줄 기본색을 고르는 도구. 기본 구성에는 없고 도구 추가 창에서 넣는다.
export const UNDERLINE_COLOR_COMMAND = "editor-plus:underline-color";

function command(commandId: string, name: string, icon?: string): CommandTool {
	return icon ? { type: "command", commandId, name, icon } : { type: "command", commandId, name };
}

// UI 문서 13쪽: 위 = 굵게·기울임 | 글자색·하이라이트 | 목록·번호, 드래그 = 굵게·글자색·하이라이트
export function createDefaultToolbars(): Record<ToolbarId, ToolItem[]> {
	return {
		top: [
			command("editor:toggle-bold", "굵게"),
			command("editor:toggle-italics", "기울임"),
			{ type: "separator" },
			command(TEXT_COLOR_COMMAND, "글자색", "baseline"),
			command(HIGHLIGHT_COLOR_COMMAND, "하이라이트", "highlighter"),
			{ type: "separator" },
			command("editor:toggle-bullet-list", "목록"),
			command("editor:toggle-numbered-list", "번호 목록"),
		],
		drag: [
			command("editor:toggle-bold", "굵게"),
			command(TEXT_COLOR_COMMAND, "글자색", "baseline"),
			command(HIGHLIGHT_COLOR_COMMAND, "하이라이트", "highlighter"),
		],
	};
}

export function getAt(list: ToolItem[], path: ItemPath): ToolItem | undefined {
	const top = list[path[0]];
	if (path.length === 1) return top;
	return top?.type === "group" ? top.items[path[1]] : undefined;
}

function parentOf(list: ToolItem[], path: ItemPath): ToolItem[] | undefined {
	if (path.length === 1) return list;
	const group = list[path[0]];
	return group?.type === "group" ? group.items : undefined;
}

export function removeAt(list: ToolItem[], path: ItemPath): ToolItem | undefined {
	const parent = parentOf(list, path);
	const index = path[path.length - 1];
	if (!parent || index < 0 || index >= parent.length) return undefined;
	return parent.splice(index, 1)[0];
}

// 지운 자리에 그대로 되돌린다(✕ 뒤 "되돌리기").
export function insertAt(list: ToolItem[], path: ItemPath, item: ToolItem): void {
	const parent = parentOf(list, path) ?? list;
	const index = Math.min(Math.max(path[path.length - 1], 0), parent.length);
	parent.splice(index, 0, item);
}

function findPath(list: ToolItem[], item: ToolItem): ItemPath | undefined {
	for (let i = 0; i < list.length; i++) {
		const top = list[i];
		if (top === item) return [i];
		if (top.type === "group") {
			const j = top.items.indexOf(item);
			if (j >= 0) return [i, j];
		}
	}
	return undefined;
}

// 끌어 놓기. 성공하면 true. 묶음은 다른 묶음 안으로 들어가지 않는다.
export function moveItem(list: ToolItem[], from: ItemPath, to: DropTarget): boolean {
	const item = getAt(list, from);
	const target = getAt(list, to.path);
	if (!item || !target || item === target) return false;
	if (to.position === "inside" && target.type !== "group") return false;
	if (item.type === "group" && (to.position === "inside" || to.path.length === 2)) return false;

	removeAt(list, from);
	const targetPath = findPath(list, target);
	if (!targetPath) return false;

	if (to.position === "inside") {
		(target as GroupTool).items.push(item);
		return true;
	}
	const index = targetPath[targetPath.length - 1] + (to.position === "after" ? 1 : 0);
	const parent = parentOf(list, targetPath) ?? list;
	parent.splice(index, 0, item);
	return true;
}

// 이미 넣은 명령 ✓ 표시와 "이미 있어요" 알림에 쓴다. 묶음 안 명령도 센다.
export function commandIdsIn(list: ToolItem[]): Set<string> {
	const ids = new Set<string>();
	for (const item of list) {
		if (item.type === "command") ids.add(item.commandId);
		if (item.type === "group") for (const child of item.items) if (child.type === "command") ids.add(child.commandId);
	}
	return ids;
}

// 도구 추가 창에서 다시 눌러 빼기. 묶음 안에 있는 것도 뺀다.
export function removeCommand(list: ToolItem[], commandId: string): boolean {
	let removed = false;
	for (let i = list.length - 1; i >= 0; i--) {
		const item = list[i];
		if (item.type === "command" && item.commandId === commandId) {
			list.splice(i, 1);
			removed = true;
		} else if (item.type === "group" && removeCommand(item.items, commandId)) {
			removed = true;
		}
	}
	return removed;
}
