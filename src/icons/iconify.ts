import { requestUrl } from "obsidian";
import { iconDataUrls, IconName, readIcon, readSearchResult, searchUrl } from "./iconifyData";
import { SvgIcon, toObsidianIcon } from "./svgIcon";

export interface OnlineIcon extends IconName {
	icon: SvgIcon;
	// addIcon 규격으로 바꾼 그림
	content: string;
}

// 밖으로 보내는 것은 검색어와, 그 결과로 나온 아이콘 이름뿐이다.
export async function searchOnlineIcons(query: string): Promise<OnlineIcon[]> {
	const names = readSearchResult(await getJson(searchUrl(query)));
	const answers = await Promise.all(iconDataUrls(names).map(getJson));
	const icons: OnlineIcon[] = [];
	for (const name of names) {
		for (const answer of answers) {
			const icon = readIcon(answer, name);
			const content = icon && toObsidianIcon(icon);
			if (icon && content) icons.push({ ...name, icon, content });
		}
	}
	return icons;
}

async function getJson(url: string): Promise<unknown> {
	let response;
	try {
		response = await requestUrl({ url, throw: false });
	} catch (error) {
		console.error("editor-plus: 아이콘 사이트 연결 실패", error);
		throw new Error("아이콘 사이트에 연결할 수 없어요. 인터넷 연결을 확인하고 다시 찾아 주세요.");
	}
	if (response.status !== 200) throw new Error(`아이콘 사이트가 답하지 않아요(${response.status}). 잠시 뒤 다시 찾아 주세요.`);
	return response.json;
}
