import type { ViewSettings } from "../settings/data";

// 보기 설정 값은 "headings.1.size"처럼 점으로 이은 경로로 읽고 쓴다.
// 행 하나가 경로 하나를 맡아서, 행·CSS 변수·되돌리기가 같은 이름을 쓴다.

export type ViewValue = number | string | undefined;

export function getViewValue(view: ViewSettings, path: string): ViewValue {
	let node: unknown = view;
	for (const key of path.split(".")) {
		if (typeof node !== "object" || node === null) return undefined;
		node = (node as Record<string, unknown>)[key];
	}
	return typeof node === "number" || typeof node === "string" ? node : undefined;
}

// undefined를 넣으면 그 값을 지워서 테마 기본값으로 돌아가게 한다. 비게 된 묶음도 지운다.
export function setViewValue(view: ViewSettings, path: string, value: ViewValue): void {
	const keys = path.split(".");
	const parents: Record<string, unknown>[] = [];
	let node = view as unknown as Record<string, unknown>;
	for (const key of keys.slice(0, -1)) {
		parents.push(node);
		if (typeof node[key] !== "object" || node[key] === null) {
			if (value === undefined) return;
			node[key] = {};
		}
		node = node[key] as Record<string, unknown>;
	}
	const last = keys[keys.length - 1];
	if (value === undefined) delete node[last];
	else node[last] = value;

	for (let i = parents.length - 1; i >= 0; i--) {
		const child = parents[i][keys[i]] as Record<string, unknown>;
		if (Object.keys(child).length > 0) break;
		delete parents[i][keys[i]];
	}
}
