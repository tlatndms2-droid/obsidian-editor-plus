import type { MarkKind } from "./syntax";

// Easy Markdown 기능 목록. 명령 등록·설정 탭·켜기/끄기가 모두 이 목록을 읽는다.
export type FeatureId = MarkKind | "ruby" | "tooltip" | "progress";

export interface EasyFeature {
	id: FeatureId;
	name: string;
	// 플러그인 이름 머리말을 뺀 명령 id
	commandId: string;
	icon: string;
	hotkey: { shift: boolean; key: string };
}

export const EASY_FEATURES: EasyFeature[] = [
	{ id: "fg", name: "글자색", commandId: "easy-text-color", icon: "baseline", hotkey: { shift: true, key: "C" } },
	{ id: "hl", name: "하이라이트", commandId: "easy-highlight", icon: "highlighter", hotkey: { shift: true, key: "H" } },
	{ id: "ul", name: "밑줄", commandId: "easy-underline", icon: "underline", hotkey: { shift: false, key: "U" } },
	{ id: "ruby", name: "윗주", commandId: "easy-ruby", icon: "a-large-small", hotkey: { shift: true, key: "R" } },
	{ id: "tooltip", name: "툴팁", commandId: "easy-tooltip", icon: "message-square", hotkey: { shift: true, key: "D" } },
	{ id: "progress", name: "진행 막대", commandId: "easy-progress", icon: "percent", hotkey: { shift: true, key: "B" } },
];

export type IsFeatureOn = (id: FeatureId) => boolean;
