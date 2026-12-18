// 드래그 툴바 자리 계산. 화면(뷰포트) 좌표만 다루는 순수 함수라 vitest로 시험한다.

export interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

export interface PlacementInput {
	// 선택 첫 글자와 마지막 글자의 자리(coordsAtPos)
	start: Box;
	end: Box;
	// 노트가 보이는 칸(편집기 스크롤 영역)
	bounds: Box;
	width: number;
	height: number;
	// 선택 위에 뜨는 Claudian 질문 칸 높이. 안 떠 있으면 0
	aboveReserve: number;
}

export type Placement = { visible: false } | { visible: true; left: number; top: number; flipped: boolean };

// 선택과 툴바 사이 틈
export const GAP = 6;

export function placeDragToolbar(input: PlacementInput): Placement {
	const { start, end, bounds, width, height, aboveReserve } = input;
	// 선택이 화면 밖으로 완전히 나가면 숨긴다.
	if (end.bottom < bounds.top || start.top > bounds.bottom) return { visible: false };

	// 늘 선택 아래가 먼저. 아래 공간이 없을 때만 선택 위로 뒤집고,
	// 그때는 Claudian 칸과 겹치지 않게 그 칸 높이만큼 더 띄운다 (PLAN 6장).
	const below = end.bottom + GAP;
	const flipped = below + height > bounds.bottom;
	const top = flipped ? start.top - GAP - height - (aboveReserve > 0 ? aboveReserve + GAP : 0) : below;

	// 한 줄 선택이면 선택 시작에, 여러 줄이면 마지막 줄 끝 근처에 맞춘다.
	const anchor = start.top === end.top ? start.left : Math.max(bounds.left, end.left - width / 2);
	const maxLeft = Math.max(bounds.left, bounds.right - width);
	const left = Math.min(Math.max(anchor, bounds.left), maxLeft);
	return { visible: true, left, top, flipped };
}
