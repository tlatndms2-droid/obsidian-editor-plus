import type { IsFeatureOn } from "./features";
import { markClass } from "./live";
import { MarkKind, parseLine, resolveColor } from "./syntax";
import { renderWidget } from "./widgetView";

// 읽기 모드(캔버스 카드 포함)에서 꾸밈을 그린다.
// Obsidian이 ==#hex:글==를 <mark>, __#hex:글__를 <strong>으로 이미 바꿔 놓으므로
// 그 요소 앞머리의 "#hex:"를 떼고 색을 입힌다. !!는 Obsidian이 모르는 기호라 글 사이에서 찾는다.

const COLOR_HEAD_RE = /^(#[0-9a-fA-F]{3,8}):/;
const SKIP_SELECTOR = "code, pre, .math, .ep-em-progress, .ep-em-ruby, .ep-em-tip";

export function processReading(root: HTMLElement, isOn: IsFeatureOn): void {
	for (const el of Array.from(root.querySelectorAll<HTMLElement>("mark, strong"))) {
		if (el.closest(SKIP_SELECTOR)) continue;
		const kind = el.tagName === "MARK" ? "hl" : "ul";
		if (isOn(kind)) colorElement(el, kind);
	}
	processTextMarks(root, isOn);
}

// <mark>#hex:글</mark> → 색 하이라이트, <strong>#hex:글</strong> → 색 밑줄(굵게 아님).
function colorElement(el: HTMLElement, kind: MarkKind): void {
	const head = COLOR_HEAD_RE.exec(el.textContent ?? "");
	if (!head) return;
	removeLeadingText(el, head[0].length);
	el.className = `${el.className} ${markClass(kind, false)}`.trim();
	el.style.setProperty("--ep-em", head[1]);
}

// 요소 안 글의 앞쪽 n글자를 지운다(글이 여러 노드로 나뉘어 있어도).
function removeLeadingText(el: HTMLElement, count: number): void {
	const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
	let left = count;
	const empty: Text[] = [];
	while (left > 0 && walker.nextNode()) {
		const node = walker.currentNode as Text;
		const take = Math.min(left, node.data.length);
		node.data = node.data.slice(take);
		left -= take;
		if (!node.data) empty.push(node);
	}
	// Obsidian이 #hex를 태그 링크(<a class="tag">)로 바꿔 두기도 해서, 비게 된 요소도 함께 지운다.
	for (const node of empty) {
		let parent = node.parentElement;
		node.remove();
		while (parent && parent !== el && !parent.textContent) {
			const next = parent.parentElement;
			parent.remove();
			parent = next;
		}
	}
}

// 글 노드 안의 !!#hex:…!!, 예전 {{…}}, 윗주·툴팁·진행 막대.
// 꾸밈 안에 다른 요소(<mark> 등)가 들어 있을 수 있어서 같은 부모의 형제 노드를 이어 붙여 본다.
function processTextMarks(root: HTMLElement, isOn: IsFeatureOn): void {
	const parents = new Set<Node>();
	const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) {
		const node = walker.currentNode as Text;
		const parent = node.parentElement;
		if (!parent || parent.closest(SKIP_SELECTOR)) continue;
		if (/[!{]/.test(node.data)) parents.add(parent);
	}
	for (const parent of parents) processChildren(parent as HTMLElement, isOn);
}

function processChildren(parent: HTMLElement, isOn: IsFeatureOn): void {
	// 바깥 꾸밈부터 하나씩 감싸고, 감쌀 때마다 다시 찾는다.
	for (let guard = 0; guard < 200; guard++) {
		if (!wrapFirst(parent, isOn)) return;
	}
}

// 부모의 자식들을 한 줄 글처럼 이어서 보고(요소는 글자 하나 자리 차지), 처음 찾은 꾸밈 하나를 감싼다.
function wrapFirst(parent: HTMLElement, isOn: IsFeatureOn): boolean {
	const children = Array.from(parent.childNodes);
	let text = "";
	const starts: number[] = [];
	for (const child of children) {
		starts.push(text.length);
		// 요소는 글로 보지 않도록 기호가 아닌 한 글자로 둔다.
		text += child.nodeType === Node.TEXT_NODE ? (child as Text).data : "\u0000";
	}
	const node = parseLine(text).find((n) => {
		if (!isOn(n.type === "mark" ? n.kind : n.type)) return false;
		if (n.type === "mark") return true;
		// 윗주·툴팁은 읽기 모드에서 뜻이 비어 있으면 글 그대로 둔다
		if (n.type === "progress") return n.digits !== "";
		return n.note !== "" && !text.slice(n.from, n.to).includes("\u0000");
	});
	if (!node) return false;
	const doc = parent.ownerDocument;
	const range = doc.createRange();
	const setPoint = (offset: number, isStart: boolean) => {
		// offset이 들어 있는 글 노드를 찾는다
		for (let i = 0; i < children.length; i++) {
			const start = starts[i];
			const end = i + 1 < children.length ? starts[i + 1] : text.length;
			const child = children[i];
			const inside = isStart ? offset >= start && offset < end : offset > start && offset <= end;
			if (!inside) continue;
			if (child.nodeType === Node.TEXT_NODE) {
				if (isStart) range.setStart(child, offset - start);
				else range.setEnd(child, offset - start);
			} else if (isStart) range.setStartBefore(child);
			else range.setEndAfter(child);
			return;
		}
	};
	setPoint(node.from, true);
	setPoint(node.to, false);

	if (node.type !== "mark") {
		range.deleteContents();
		range.insertNode(renderWidget(node, doc));
		return true;
	}
	const contents = range.extractContents();
	const span = doc.createElement("span");
	span.className = markClass(node.kind, node.half);
	span.style.setProperty("--ep-em", resolveColor(node.color));
	span.appendChild(contents);
	removeLeadingText(span, node.textFrom - node.from);
	removeTrailingText(span, node.to - node.textTo);
	range.insertNode(span);
	// 안쪽 꾸밈은 다음 차례에 span 안에서 찾는다
	processChildren(span, isOn);
	return true;
}

function removeTrailingText(el: HTMLElement, count: number): void {
	const texts: Text[] = [];
	const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) texts.push(walker.currentNode as Text);
	let left = count;
	for (let i = texts.length - 1; i >= 0 && left > 0; i--) {
		const node = texts[i];
		const take = Math.min(left, node.data.length);
		node.data = node.data.slice(0, node.data.length - take);
		left -= take;
		if (!node.data) node.remove();
	}
}
