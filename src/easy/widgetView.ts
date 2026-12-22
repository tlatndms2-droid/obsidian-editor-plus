import type { WidgetNode } from "./syntax";

// 윗주·툴팁·진행 막대의 모양. 편집 화면·읽기 모드·설정 미리보기가 같이 쓴다.
export function renderWidget(node: WidgetNode, doc: Document): HTMLElement {
	if (node.type === "progress") {
		const wrap = doc.createElement("span");
		wrap.className = "ep-em-progress";
		const bar = wrap.appendChild(doc.createElement("span"));
		bar.className = "ep-em-bar";
		const fill = bar.appendChild(doc.createElement("span"));
		fill.className = "ep-em-fill";
		fill.style.width = `${node.value}%`;
		const num = wrap.appendChild(doc.createElement("span"));
		num.className = "ep-em-num";
		num.textContent = `${node.value}%`;
		return wrap;
	}
	if (node.type === "ruby") {
		const ruby = doc.createElement("ruby");
		ruby.className = "ep-em-ruby";
		if (node.color) ruby.style.setProperty("--ep-em", node.color);
		ruby.appendChild(doc.createTextNode(node.word));
		ruby.appendChild(doc.createElement("rt")).textContent = node.note;
		return ruby;
	}
	const wrap = doc.createElement("span");
	wrap.className = "ep-em-tip";
	if (node.color) wrap.style.setProperty("--ep-em", node.color);
	wrap.appendChild(doc.createElement("span")).textContent = node.word;
	const bubble = wrap.appendChild(doc.createElement("span"));
	bubble.className = "ep-em-tip-bubble";
	bubble.textContent = node.note;
	return wrap;
}
