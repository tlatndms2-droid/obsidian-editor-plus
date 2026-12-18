import { App, Menu, setIcon, setTooltip } from "obsidian";
import type { ToolItem } from "../settings/data";
import { findCommand } from "./commands";
import { HIGHLIGHT_COLOR_COMMAND, TEXT_COLOR_COMMAND, UNDERLINE_COLOR_COMMAND, type CommandTool } from "./model";

const COLOR_COMMANDS = [TEXT_COLOR_COMMAND, HIGHLIGHT_COLOR_COMMAND, UNDERLINE_COLOR_COMMAND];

// 이름 풍선은 0.5초 뒤에 뜬다 (UI 문서 01쪽).
const TOOLTIP_DELAY_MS = 500;
// 새로 넣은 버튼이 깜빡이는 시간 (UI 문서 06쪽).
const FLASH_MS = 600;
const MISSING_ICON = "circle-help";

export interface ToolLook {
	icon: string;
	name: string;
	source: string;
	// 명령을 찾을 수 없음(플러그인이 꺼졌거나 아직 없는 editor-plus 도구)
	missing: boolean;
}

// 버튼·설정 행·도구 추가 창이 같은 아이콘·이름·출처를 쓰도록 한 곳에서 정한다.
export function describeTool(app: App, item: ToolItem): ToolLook {
	if (item.type === "separator") return { icon: "", name: "구분선", source: "", missing: false };
	if (item.type === "group") return { icon: item.icon, name: item.name, source: `묶음 ${item.items.length}개`, missing: false };
	const command = findCommand(app, item.commandId);
	return {
		icon: item.icon ?? command?.icon ?? MISSING_ICON,
		name: item.name ?? command?.name ?? item.commandId,
		source: command?.source ?? (item.commandId.startsWith("editor-plus:") ? "editor-plus" : "없는 명령"),
		missing: !command,
	};
}

export interface RenderOptions {
	onRun(item: CommandTool): void;
	// 이 자리(맨 위 목록 번호)의 버튼을 잠깐 깜빡인다.
	flashIndex?: number;
}

// 두 툴바와 설정의 "지금 모습" 줄이 함께 쓴다.
export function renderToolbar(container: HTMLElement, app: App, items: ToolItem[], options: RenderOptions): void {
	container.empty();
	container.addClass("ep-toolbar");
	items.forEach((item, index) => {
		const el = renderItem(container, app, item, options);
		if (el && index === options.flashIndex) flash(el);
	});
}

function renderItem(container: HTMLElement, app: App, item: ToolItem, options: RenderOptions): HTMLElement | null {
	if (item.type === "separator") {
		container.createSpan({ cls: "ep-tb-sep" });
		return null;
	}
	const look = describeTool(app, item);
	const button = container.createEl("button", { cls: "ep-tb-button clickable-icon", attr: { "aria-label": look.name } });
	setIcon(button.createSpan({ cls: "ep-tb-icon" }), look.icon);
	setTooltip(button, look.source ? `${look.name} · ${look.source}` : look.name, { delay: TOOLTIP_DELAY_MS });
	button.toggleClass("is-missing", look.missing);

	if (item.type === "command") {
		// 색 도구가 어느 버튼에서 불렸는지 찾고, 브러시 테두리를 그릴 때 쓴다.
		button.dataset.command = item.commandId;
		if (COLOR_COMMANDS.includes(item.commandId)) addColorBar(button);
		button.addEventListener("click", () => options.onRun(item));
		return button;
	}

	// 묶음: 아이콘 옆 작은 ▾, 누르면 안의 도구가 메뉴로 펼쳐진다.
	button.addClass("ep-tb-group");
	setIcon(button.createSpan({ cls: "ep-tb-caret" }), "chevron-down");
	button.addEventListener("click", (evt) => {
		const menu = new Menu();
		for (const child of item.items) {
			if (child.type !== "command") continue;
			const childLook = describeTool(app, child);
			menu.addItem((m) => m.setIcon(childLook.icon).setTitle(childLook.name).onClick(() => options.onRun(child)));
		}
		if (item.items.length === 0) menu.addItem((m) => m.setTitle("빈 묶음").setDisabled(true));
		menu.showAtMouseEvent(evt);
	});
	return button;
}

// 아이콘 아래 마지막 색 막대와 옆의 작은 ▾ (UI 문서 10쪽). 막대 색은 body의 CSS 변수가 정한다.
function addColorBar(button: HTMLElement): void {
	button.addClass("ep-tb-color");
	const icon = button.querySelector(".ep-tb-icon");
	const stack = button.createSpan({ cls: "ep-tb-color-stack" });
	if (icon) stack.appendChild(icon);
	stack.createSpan({ cls: "ep-tb-color-bar" });
	button.prepend(stack);
	setIcon(button.createSpan({ cls: "ep-tb-caret" }), "chevron-down");
}

function flash(el: HTMLElement): void {
	el.addClass("ep-flash");
	window.setTimeout(() => el.removeClass("ep-flash"), FLASH_MS);
}
