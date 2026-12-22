import { EditorView, WidgetType } from "@codemirror/view";
import { fieldRange, parseLine, WidgetNode } from "./syntax";
import { renderWidget } from "./widgetView";

// 윗주·툴팁·진행 막대를 그 자리에서 고친다. easy-markdown 0.3.0의 입력 방식과 같다.
// 칸에 쓴 글은 바로 노트의 {…} 안에 반영한다.

const WIDGET_CLASS = "ep-em-widget";
const EDIT_CLASS = "ep-em-edit";

interface Field {
	placeholder: string;
	// 입력 중 걸러내기
	clean(text: string): string;
	// 끝낼 때 정리
	finalize(text: string): string;
	// 비운 채 끝내면 {…} 전체를 이 글로 바꾼다
	whenEmpty(node: WidgetNode): string;
	onInput?(text: string): void;
}

export class EasyWidget extends WidgetType {
	constructor(private node: WidgetNode) {
		super();
	}

	eq(other: EasyWidget): boolean {
		return JSON.stringify({ ...other.node, from: 0, to: 0, colorFrom: 0, colorTo: 0 }) === JSON.stringify({ ...this.node, from: 0, to: 0, colorFrom: 0, colorTo: 0 });
	}

	toDOM(view: EditorView): HTMLElement {
		return buildEditable(view, this.node);
	}

	// 쓰는 중이면 DOM을 그대로 둬서 커서와 한글 조합이 끊기지 않게 한다.
	updateDOM(dom: HTMLElement): boolean {
		const active = dom.ownerDocument.activeElement;
		return dom.dataset.type === this.node.type && active !== null && active !== dom && dom.contains(active);
	}

	ignoreEvent(): boolean {
		return true;
	}
}

// 단축키로 막 만든 위젯의 입력 칸에 커서를 넣는다.
// 툴바나 명령 창이 명령을 실행한 뒤 편집기로 초점을 돌려놓으므로, 그다음에 옮긴다.
export function focusWidgetAt(view: EditorView, from: number, selectAll: boolean): void {
	window.setTimeout(() => {
		const widgets = Array.from(view.contentDOM.querySelectorAll<HTMLElement>(`.${WIDGET_CLASS}`));
		const edit = widgets.find((widget) => view.posAtDOM(widget) === from)?.querySelector<HTMLElement>(`.${EDIT_CLASS}`);
		if (edit) placeCaret(edit, selectAll);
	}, 0);
}

function buildEditable(view: EditorView, node: WidgetNode): HTMLElement {
	const doc = view.dom.ownerDocument;
	const root = renderWidget(node, doc);
	root.classList.add(WIDGET_CLASS);
	root.dataset.type = node.type;
	const edit = doc.createElement("span");

	if (node.type === "progress") {
		const fill = root.querySelector<HTMLElement>(".ep-em-fill");
		root.querySelector(".ep-em-num")?.replaceChildren(edit, "%");
		edit.textContent = node.digits;
		makeEditable(view, root, edit, {
			placeholder: "0",
			clean: (text) => text.replace(/\D/g, "").slice(0, 3),
			finalize: (text) => (text === "" ? "" : String(Math.min(100, parseInt(text, 10)))),
			whenEmpty: () => "",
			onInput: (text) => {
				if (fill) fill.style.width = `${Math.min(100, parseInt(text || "0", 10))}%`;
			},
		});
		// 막대를 눌러도 숫자를 고친다.
		onPress(root, () => placeCaret(edit, true));
		return root;
	}

	root.querySelector("rt, .ep-em-tip-bubble")?.replaceChildren(edit);
	edit.textContent = node.note;
	makeEditable(view, root, edit, {
		placeholder: node.type === "ruby" ? "작은 글씨 입력" : "설명 입력",
		clean: (text) => text.replace(/[{}\n]/g, ""),
		finalize: (text) => text,
		whenEmpty: (current) => (current.type === "progress" ? "" : current.word),
	});
	// 윗주는 단어를 누르면, 툴팁은 단어를 두 번 누르면 원문을 펼친다. 툴팁을 한 번 누르면 설명을 고친다.
	onPress(root, (evt) => {
		if (node.type === "ruby" || evt.detail >= 2) revealSource(view, root);
		else placeCaret(edit, false);
	});
	return root;
}

function onPress(root: HTMLElement, run: (evt: MouseEvent) => void): void {
	root.addEventListener("mousedown", (evt) => {
		if (evt.button !== 0) return;
		evt.preventDefault();
		evt.stopPropagation();
		run(evt);
	});
}

// 지금 문서에서 이 위젯이 차지하는 {…}를 다시 찾는다. 앞쪽 글이 바뀌면 자리가 밀린다.
function locate(view: EditorView, root: HTMLElement): { from: number; node: WidgetNode } | null {
	if (!root.isConnected) return null;
	const pos = view.posAtDOM(root);
	const line = view.state.doc.lineAt(pos);
	const node = parseLine(line.text).find((n): n is WidgetNode => n.type === root.dataset.type && line.from + n.from === pos);
	return node ? { from: line.from, node } : null;
}

function revealSource(view: EditorView, root: HTMLElement): void {
	const found = locate(view, root);
	if (!found) return;
	const { from, node } = found;
	const wordEnd = node.type === "progress" ? node.from + 1 : node.colorTo + node.word.length;
	view.dispatch({ selection: { anchor: from + wordEnd } });
	view.focus();
}

function placeCaret(edit: HTMLElement, selectAll: boolean): void {
	edit.focus();
	// 캔버스 카드 편집기는 iframe 안에 있어서 그 문서의 커서를 옮긴다.
	const doc = edit.ownerDocument;
	const range = doc.createRange();
	range.selectNodeContents(edit);
	if (!selectAll) range.collapse(false);
	const selection = doc.getSelection();
	selection?.removeAllRanges();
	selection?.addRange(range);
}

function makeEditable(view: EditorView, root: HTMLElement, edit: HTMLElement, field: Field): void {
	edit.className = EDIT_CLASS;
	edit.contentEditable = "plaintext-only";
	edit.spellcheck = false;
	edit.dataset.placeholder = field.placeholder;
	let finishing = false;

	const sync = () => {
		const found = locate(view, root);
		if (!found) return;
		const raw = edit.textContent ?? "";
		const text = field.clean(raw);
		// 다 지우면 브라우저가 <br>을 남기기도 해서, 비운 칸은 정말로 비워야 안내 글이 보인다.
		if (text !== raw || (text === "" && edit.firstChild)) {
			edit.textContent = text;
			placeCaret(edit, false);
		}
		field.onInput?.(text);
		const [a, b] = fieldRange(found.node);
		if (view.state.sliceDoc(found.from + a, found.from + b) === text) return;
		view.dispatch({ changes: { from: found.from + a, to: found.from + b, insert: text } });
	};

	const finish = (refocus: boolean) => {
		if (finishing) return;
		finishing = true;
		const found = locate(view, root);
		if (found) {
			const { from, node } = found;
			const text = field.finalize(field.clean(edit.textContent ?? ""));
			const [a, b] = fieldRange(node);
			const change =
				text === ""
					? { from: from + node.from, to: from + node.to, insert: field.whenEmpty(node) }
					: { from: from + a, to: from + b, insert: text };
			const end = from + node.to + change.insert.length - (change.to - change.from);
			const changed = view.state.sliceDoc(change.from, change.to) !== change.insert;
			if (changed || refocus) {
				view.dispatch({ changes: changed ? change : undefined, selection: refocus ? { anchor: end } : undefined });
			}
		}
		if (refocus) view.focus();
		finishing = false;
	};

	edit.addEventListener("input", (evt) => {
		if (!(evt as InputEvent).isComposing) sync();
	});
	edit.addEventListener("compositionend", sync);
	edit.addEventListener("mousedown", (evt) => evt.stopPropagation());
	edit.addEventListener("keydown", (evt) => {
		evt.stopPropagation();
		if (evt.isComposing) return;
		// 그대로 두면 노트 전체가 골라져서, 이어서 치는 글자가 노트를 지운다.
		if (evt.code === "KeyA" && (evt.ctrlKey || evt.metaKey)) {
			evt.preventDefault();
			placeCaret(edit, true);
			return;
		}
		if (evt.key !== "Enter" && evt.key !== "Escape") return;
		evt.preventDefault();
		finish(true);
	});
	// 편집기가 화면을 고치는 도중에 칸이 빠지면서 blur가 오기도 해서 한 박자 늦춘다.
	// 그 사이 사라진 칸과, 다른 창에 다녀온 것뿐이라 아직 초점이 있는 칸은 끝내지 않는다.
	edit.addEventListener("blur", () => {
		window.setTimeout(() => {
			if (edit.isConnected && edit.ownerDocument.activeElement !== edit) finish(false);
		}, 0);
	});
}
