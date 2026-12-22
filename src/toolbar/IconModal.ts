import { getIconIds, Modal, setIcon, Setting } from "obsidian";
import { OnlineIcon, searchOnlineIcons } from "../icons/iconify";
import { COLLECTIONS, iconId, iconLabel, SEARCH_LIMIT } from "../icons/iconifyData";
import { hasKorean, toEnglishQuery } from "../icons/searchWords";
import type EditorPlusPlugin from "../main";

export interface IconChoice {
	icon: string;
	name: string;
}

export interface IconModalOptions {
	title: string;
	// 창 제목 아래에 흐리게 보이는 한 줄(예: "Sort lines 넣기")
	subtitle?: string;
	icon?: string;
	name: string;
	confirmText: string;
}

type TabId = "mine" | "online";
const TABS: { id: TabId; label: string }[] = [
	{ id: "mine", label: "내 아이콘" },
	{ id: "online", label: "온라인에서 찾기" },
];

// 아이콘 찾기 칸에 한 번에 보일 아이콘 수. 다 그리면 창이 느려진다.
const MAX_ICONS = 120;

// 아이콘 없는 명령을 넣을 때, 도구·묶음의 아이콘과 이름을 고칠 때 뜨는 창 (UI 문서 06쪽 2번)
export class IconModal extends Modal {
	private icon: string | undefined;
	private name: string;
	private tab: TabId = "mine";
	private queries: Record<TabId, string> = { mine: "", online: "" };
	private online: { icons: OnlineIcon[]; message: string } = { icons: [], message: "찾을 말을 쓰고 Enter를 누르세요." };
	// 늦게 온 예전 검색 결과가 새 결과를 덮지 않게 한다.
	private searchCount = 0;
	private tabsEl!: HTMLElement;
	private searchEl!: HTMLInputElement;
	private findButton!: HTMLButtonElement;
	private gridEl!: HTMLElement;
	private sourceEl!: HTMLElement;
	private previewBar!: HTMLElement;
	private confirmButton!: HTMLButtonElement;

	constructor(private plugin: EditorPlusPlugin, private options: IconModalOptions, private onSubmit: (choice: IconChoice) => void) {
		super(plugin.app);
		// 명령 아이콘은 "lucide-list"처럼 오고, 아이콘 칸 이름은 머리말을 뺀 "list"라 맞춰 둔다.
		this.icon = options.icon?.replace(/^lucide-/, "");
		this.name = options.name;
		// 고칠 때는 지금 아이콘이 바로 보이고 골라져 있게 한다.
		this.queries.mine = this.icon ?? "";
	}

	onOpen(): void {
		this.modalEl.addClass("ep-icon-modal");
		this.setTitle(this.options.title);
		const { contentEl } = this;
		if (this.options.subtitle) contentEl.createDiv({ cls: "ep-icon-subtitle", text: this.options.subtitle });

		this.tabsEl = contentEl.createDiv({ cls: "editor-plus-tabs" });
		const searchRow = contentEl.createDiv({ cls: "ep-icon-search-row" });
		this.searchEl = searchRow.createEl("input", { cls: "ep-icon-search", attr: { type: "search" } });
		this.searchEl.addEventListener("input", () => {
			this.queries[this.tab] = this.searchEl.value;
			// 온라인은 쓰는 동안 보내지 않고, Enter나 찾기를 눌렀을 때만 찾는다.
			if (this.tab === "mine") this.drawGrid();
		});
		this.searchEl.addEventListener("keydown", (evt) => {
			if (evt.key !== "Enter" || this.tab !== "online") return;
			evt.preventDefault();
			// 한글을 조합하던 중이면 글자가 칸에 다 들어간 뒤에 찾는다.
			window.setTimeout(() => void this.searchOnline(), 0);
		});
		this.findButton = searchRow.createEl("button", { text: "찾기" });
		this.findButton.addEventListener("click", () => void this.searchOnline());

		this.gridEl = contentEl.createDiv({ cls: "ep-icon-grid" });
		this.sourceEl = contentEl.createDiv({ cls: "ep-icon-source" });
		this.drawSource();

		new Setting(contentEl).setName("툴바 이름").addText((text) =>
			text.setValue(this.name).onChange((value) => {
				this.name = value;
				this.updatePreview();
			}),
		);

		const previewRow = contentEl.createDiv({ cls: "ep-icon-preview" });
		previewRow.createSpan({ cls: "ep-icon-preview-label", text: "미리보기" });
		this.previewBar = previewRow.createDiv({ cls: "ep-toolbar" });

		new Setting(contentEl)
			.addButton((b) => b.setButtonText("취소").onClick(() => this.close()))
			.addButton((b) => {
				this.confirmButton = b.buttonEl;
				b.setButtonText(this.options.confirmText)
					.setCta()
					.onClick(() => {
						if (!this.icon) return;
						this.onSubmit({ icon: this.icon, name: this.name.trim() || this.options.name });
						this.close();
					});
			});

		this.showTab("mine");
		this.updatePreview();
	}

	onClose(): void {
		this.searchCount++;
		this.contentEl.empty();
	}

	private showTab(tab: TabId): void {
		this.tab = tab;
		this.tabsEl.empty();
		for (const { id, label } of TABS) {
			const button = this.tabsEl.createEl("button", { cls: "editor-plus-tab", text: label, attr: { "data-tab": id } });
			button.toggleClass("is-active", id === tab);
			button.addEventListener("click", () => this.showTab(id));
		}
		this.searchEl.value = this.queries[tab];
		this.searchEl.placeholder = tab === "mine" ? "아이콘 찾기" : "예: 폴더, 별, folder";
		this.findButton.toggle(tab === "online");
		this.sourceEl.toggle(tab === "online");
		this.drawGrid();
		this.searchEl.focus();
	}

	private updatePreview(): void {
		this.previewBar.empty();
		const button = this.previewBar.createEl("button", { cls: "ep-tb-button clickable-icon", attr: { "aria-label": this.name } });
		setIcon(button.createSpan({ cls: "ep-tb-icon" }), this.icon ?? "circle-dashed");
		this.confirmButton.disabled = !this.icon;
	}

	// ───── 아이콘 칸 ─────

	private drawGrid(): void {
		this.gridEl.empty();
		this.gridEl.scrollTop = 0;
		if (this.tab === "mine") this.drawMine();
		else this.drawOnline();
	}

	private drawMine(): void {
		const query = this.queries.mine.trim().toLowerCase();
		const english = toEnglishQuery(query);
		// 받은 아이콘을 앞에 둔다. 120개까지만 보여서 뒤에 두면 안 보일 수 있다.
		const received = this.plugin.settings.icons.map((icon) => icon.id);
		const builtIn = getIconIds()
			.map((id) => id.replace(/^lucide-/, ""))
			.filter((id) => !received.includes(id));
		const matches = [...received, ...builtIn].filter((id) => id.includes(query) || id.includes(english)).slice(0, MAX_ICONS);
		for (const id of matches) setIcon(this.addCell(id, () => undefined), id);
		if (matches.length === 0) this.gridEl.createDiv({ cls: "ep-icon-empty", text: "찾는 아이콘이 없어요" });
	}

	private drawOnline(): void {
		for (const found of this.online.icons) {
			const cell = this.addCell(iconId(found), () => this.plugin.receiveIcon({ id: iconId(found), ...found.icon }));
			cell.appendChild(drawSvg(cell.ownerDocument, found.content));
		}
		if (this.online.message) this.gridEl.createDiv({ cls: "ep-icon-empty", text: this.online.message });
	}

	private addCell(id: string, beforeSelect: () => void): HTMLElement {
		const cell = this.gridEl.createEl("button", { cls: "ep-icon-cell clickable-icon", attr: { "aria-label": iconLabel(id) } });
		cell.toggleClass("is-selected", id === this.icon);
		cell.addEventListener("click", () => {
			beforeSelect();
			this.icon = id;
			this.gridEl.querySelectorAll(".is-selected").forEach((el) => el.removeClass("is-selected"));
			cell.addClass("is-selected");
			this.updatePreview();
		});
		return cell;
	}

	// ───── 온라인 ─────

	private async searchOnline(): Promise<void> {
		const query = this.searchEl.value.trim();
		if (!query) return;
		const english = toEnglishQuery(query);
		if (hasKorean(english)) {
			this.showOnline([], `"${query}"를 영어로 바꾸지 못했어요. 영어로 써 주세요. 예: folder`);
			return;
		}
		const count = ++this.searchCount;
		this.showOnline([], "찾는 중…");
		let icons: OnlineIcon[] = [];
		let message = "";
		try {
			icons = await searchOnlineIcons(english);
			if (icons.length === 0) message = `"${query}"에 맞는 아이콘이 없어요. 다른 말로 찾아 보세요.`;
			else if (icons.length >= SEARCH_LIMIT) message = `앞의 ${SEARCH_LIMIT}개만 보여요. 말을 더 붙이면 좁혀져요.`;
		} catch (error) {
			message = error instanceof Error ? error.message : String(error);
		}
		if (count === this.searchCount) this.showOnline(icons, message);
	}

	private showOnline(icons: OnlineIcon[], message: string): void {
		this.online = { icons, message };
		if (this.tab === "online") this.drawGrid();
	}

	private drawSource(): void {
		this.sourceEl.appendText("누르면 받아서 내 아이콘에 넣어요. 출처 Iconify · ");
		COLLECTIONS.forEach((collection, index) => {
			if (index > 0) this.sourceEl.appendText(", ");
			this.sourceEl.createEl("a", { text: `${collection.name}(${collection.license})`, href: collection.licenseUrl });
		});
	}
}

// 아직 받지 않은(등록하지 않은) 아이콘을 기본 아이콘과 같은 모양으로 그린다. content는 이미 거른 것이다.
function drawSvg(doc: Document, content: string): Node {
	const source = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" class="svg-icon">${content}</svg>`;
	return doc.importNode(new DOMParser().parseFromString(source, "image/svg+xml").documentElement, true);
}
