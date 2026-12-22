import { addIcon, removeIcon } from "obsidian";
import type { SavedIcon } from "../settings/data";
import { toObsidianIcon } from "./svgIcon";

// 받은 아이콘을 Obsidian에 등록한다. 설정 파일이 밖에서 바뀌었을 수 있어 등록할 때마다 다시 거른다.
export function registerIcons(icons: SavedIcon[]): void {
	for (const icon of icons) {
		const content = toObsidianIcon(icon);
		if (content) addIcon(icon.id, content);
		else console.error(`editor-plus: 받은 아이콘을 쓸 수 없음 (${icon.id})`);
	}
}

export function unregisterIcons(icons: SavedIcon[]): void {
	for (const icon of icons) removeIcon(icon.id);
}
