// 편집기를 담은 창보다 한 층 위의 z-index. 떠 있는 창이 아니면 0.
// 겹침 순서는 body에 가장 가까운 층이 정하므로, 바깥쪽에서 찾은 값이 안쪽 값을 덮는다.
export function layerOf(el: HTMLElement): number {
	const win = el.ownerDocument.defaultView ?? window;
	let layer = 0;
	for (let node: HTMLElement | null = el; node && node !== el.ownerDocument.body; node = node.parentElement) {
		const zIndex = Number.parseInt(win.getComputedStyle(node).zIndex, 10);
		if (!Number.isNaN(zIndex)) layer = zIndex + 1;
	}
	return layer;
}
