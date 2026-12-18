// Obsidian 1.15에는 ==를 치면 이모지 색(==🔴글==)을 고르는 "하이라이트 색" 편집기 제안이 들어 있다.
// 끄는 설정이 없고 조건 없이 등록되므로, editor-plus가 켜져 있는 동안 그 제안 하나만 뜨지 않게 하고
// 플러그인을 끄면 원래대로 돌린다. 공개 API가 아니라서 못 찾으면 아무것도 하지 않는다.

export interface SuggestLike {
	onTrigger: (...args: unknown[]) => unknown;
}

// 제안 목록을 그리는 함수가 하이라이트 색 견본(highlight-swatch)을 만드는 것으로 알아본다(클래스 이름은 압축돼 바뀐다).
export function isHighlightColorSuggest(suggest: object): boolean {
	const render = (Object.getPrototypeOf(suggest) as { renderSuggestion?: unknown } | null)?.renderSuggestion;
	return typeof render === "function" && String(render).includes("highlight-swatch");
}

// 제안이 뜨지 않게 하고, 되돌리는 함수를 돌려준다.
export function muteSuggest(suggest: SuggestLike): () => void {
	const hadOwn = Object.prototype.hasOwnProperty.call(suggest, "onTrigger");
	const previous = suggest.onTrigger;
	suggest.onTrigger = () => null;
	return () => {
		if (hadOwn) suggest.onTrigger = previous;
		else delete (suggest as Partial<SuggestLike>).onTrigger;
	};
}

// 앱의 편집기 제안 목록에서 하이라이트 색 제안을 찾아 막는다. 되돌리는 함수를 돌려준다.
export function muteObsidianHighlightSuggest(suggests: object[] | undefined): () => void {
	const restores = (suggests ?? []).filter(isHighlightColorSuggest).map((s) => muteSuggest(s as SuggestLike));
	return () => restores.forEach((restore) => restore());
}
