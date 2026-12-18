import { App, getIconIds, Modal, setIcon, Setting } from "obsidian";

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

// 아이콘 찾기 칸에 한 번에 보일 아이콘 수. 다 그리면 창이 느려진다.
const MAX_ICONS = 120;

// 아이콘 없는 명령을 넣을 때, 도구·묶음의 아이콘과 이름을 고칠 때 뜨는 창 (UI 문서 06쪽 2번)
export class IconModal extends Modal {
	private icon: string | undefined;
	private name: string;

	constructor(app: App, private options: IconModalOptions, private onSubmit: (choice: IconChoice) => void) {
		super(app);
		// 명령 아이콘은 "lucide-list"처럼 오고, 아이콘 칸 이름은 머리말을 뺀 "list"라 맞춰 둔다.
		this.icon = options.icon?.replace(/^lucide-/, "");
		this.name = options.name;
	}

	onOpen(): void {
		this.modalEl.addClass("ep-icon-modal");
		this.setTitle(this.options.title);
		const { contentEl } = this;
		if (this.options.subtitle) contentEl.createDiv({ cls: "ep-icon-subtitle", text: this.options.subtitle });

		const search = contentEl.createEl("input", { cls: "ep-icon-search", attr: { type: "search", placeholder: "아이콘 찾기" } });
		const grid = contentEl.createDiv({ cls: "ep-icon-grid" });

		new Setting(contentEl).setName("툴바 이름").addText((text) =>
			text.setValue(this.name).onChange((value) => {
				this.name = value;
				updatePreview();
			}),
		);

		const previewRow = contentEl.createDiv({ cls: "ep-icon-preview" });
		previewRow.createSpan({ cls: "ep-icon-preview-label", text: "미리보기" });
		const previewBar = previewRow.createDiv({ cls: "ep-toolbar" });

		let confirmButton!: HTMLButtonElement;
		new Setting(contentEl)
			.addButton((b) => b.setButtonText("취소").onClick(() => this.close()))
			.addButton((b) => {
				confirmButton = b.buttonEl;
				b.setButtonText(this.options.confirmText)
					.setCta()
					.onClick(() => {
						if (!this.icon) return;
						this.onSubmit({ icon: this.icon, name: this.name.trim() || this.options.name });
						this.close();
					});
			});

		const updatePreview = () => {
			previewBar.empty();
			const button = previewBar.createEl("button", { cls: "ep-tb-button clickable-icon", attr: { "aria-label": this.name } });
			setIcon(button.createSpan({ cls: "ep-tb-icon" }), this.icon ?? "circle-dashed");
			confirmButton.disabled = !this.icon;
		};

		const allIcons = getIconIds().map((id) => id.replace(/^lucide-/, ""));
		const drawGrid = () => {
			grid.empty();
			const query = search.value.trim().toLowerCase();
			const matches = allIcons.filter((id) => id.includes(query)).slice(0, MAX_ICONS);
			for (const id of matches) {
				const cell = grid.createEl("button", { cls: "ep-icon-cell clickable-icon", attr: { "aria-label": id } });
				setIcon(cell, id);
				cell.toggleClass("is-selected", id === this.icon);
				cell.addEventListener("click", () => {
					this.icon = id;
					grid.querySelectorAll(".is-selected").forEach((el) => el.removeClass("is-selected"));
					cell.addClass("is-selected");
					updatePreview();
				});
			}
			if (matches.length === 0) grid.createDiv({ cls: "ep-icon-empty", text: "찾는 아이콘이 없어요" });
		};
		search.addEventListener("input", drawGrid);
		// 고칠 때는 지금 아이콘이 바로 보이고 골라져 있게 한다.
		if (this.icon) search.value = this.icon;

		drawGrid();
		updatePreview();
		search.focus();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
