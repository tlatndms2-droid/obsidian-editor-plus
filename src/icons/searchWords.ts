// 아이콘 이름은 영어라서, 자주 쓰는 한국어 말은 영어로 바꿔 찾는다.
const ENGLISH: Record<string, string> = {
	폴더: "folder", 파일: "file", 문서: "file", 노트: "notebook", 메모: "note", 책: "book", 공책: "notebook", 북마크: "bookmark", 책갈피: "bookmark",
	별: "star", 하트: "heart", 마음: "heart", 집: "home", 홈: "home", 돋보기: "search", 검색: "search", 찾기: "search", 설정: "settings", 톱니: "settings", 톱니바퀴: "settings",
	연필: "pencil", 펜: "pen", 붓: "brush", 브러시: "brush", 지우개: "eraser", 색: "palette", 색상: "palette", 팔레트: "palette", 형광펜: "highlighter", 하이라이트: "highlight", 밑줄: "underline", 굵게: "bold", 기울임: "italic",
	글자: "text", 글꼴: "text", 글: "text", 제목: "heading", 목록: "list", 표: "table", 인용: "quote", 코드: "code", 링크: "link", 각주: "note", 태그: "tag", 정렬: "align", 들여쓰기: "indent",
	달력: "calendar", 날짜: "calendar", 시계: "clock", 시간: "clock", 알람: "alarm", 알림: "bell", 종: "bell", 타이머: "timer",
	체크: "check", 확인: "check", 완료: "check", 할일: "list check", 추가: "plus", 더하기: "plus", 빼기: "minus", 닫기: "x", 삭제: "trash", 지우기: "eraser", 휴지통: "trash",
	화살표: "arrow", 위: "up", 아래: "down", 왼쪽: "left", 오른쪽: "right", 새로고침: "refresh", 되돌리기: "back", 돌리기: "rotate",
	사진: "photo", 그림: "image", 이미지: "image", 카메라: "camera", 영상: "video", 비디오: "video", 음악: "music", 소리: "volume", 마이크: "microphone", 재생: "play",
	저장: "save", 복사: "copy", 붙여넣기: "clipboard", 클립보드: "clipboard", 자르기: "scissors", 가위: "scissors", 잘라내기: "scissors", 클립: "paperclip", 첨부: "paperclip", 인쇄: "printer", 다운로드: "download", 내려받기: "download", 업로드: "upload", 올리기: "upload", 공유: "share", 보내기: "send",
	사람: "user", 사용자: "user", 친구: "users", 얼굴: "face", 웃음: "smile", 손: "hand", 눈: "eye", 뇌: "brain", 생각: "bulb", 전구: "bulb", 아이디어: "bulb",
	편지: "mail", 메일: "mail", 이메일: "mail", 전화: "phone", 말풍선: "message", 대화: "message", 채팅: "chat", 댓글: "message",
	자물쇠: "lock", 잠금: "lock", 열쇠: "key", 방패: "shield", 경고: "alert", 주의: "alert", 정보: "info", 도움말: "help", 질문: "question", 물음표: "question", 느낌표: "exclamation",
	해: "sun", 태양: "sun", 달: "moon", 구름: "cloud", 비: "rain", 눈송이: "snowflake", 불: "flame", 불꽃: "flame", 번개: "bolt", 물: "droplet", 나무: "tree", 잎: "leaf", 나뭇잎: "leaf", 꽃: "flower", 산: "mountain", 지구: "world",
	고양이: "cat", 개: "dog", 강아지: "dog", 새: "bird", 물고기: "fish", 벌레: "bug", 버그: "bug",
	커피: "coffee", 음식: "food", 사과: "apple", 케이크: "cake", 선물: "gift", 돈: "coin", 동전: "coin", 지갑: "wallet", 카드: "card", 장바구니: "cart", 가방: "bag", 상자: "box",
	차: "car", 자동차: "car", 자전거: "bike", 비행기: "plane", 기차: "train", 배: "ship", 지도: "map", 위치: "pin", 핀: "pin", 깃발: "flag", 나침반: "compass",
	컴퓨터: "computer", 노트북: "laptop", 휴대폰: "mobile", 키보드: "keyboard", 마우스: "mouse", 데이터: "database", 그래프: "chart", 차트: "chart", 통계: "chart", 로봇: "robot", 마법: "wand", 게임: "game", 퍼즐: "puzzle",
	학교: "school", 졸업: "school", 병원: "hospital", 약: "pill", 건물: "building", 공장: "factory", 일: "briefcase", 도구: "tool", 망치: "hammer", 렌치: "wrench", 트로피: "trophy", 상: "award", 왕관: "crown", 로켓: "rocket", 목표: "target",
	원: "circle", 동그라미: "circle", 네모: "square", 사각형: "square", 세모: "triangle", 삼각형: "triangle", 격자: "grid", 메뉴: "menu", 필터: "filter",
};

// 모르는 한국어 말은 그대로 남는다.
export function toEnglishQuery(query: string): string {
	const text = query.trim().toLowerCase();
	const whole = lookUp(text.replace(/\s+/g, ""));
	if (whole) return whole;
	return text
		.split(/\s+/)
		.map((word) => lookUp(word) ?? word)
		.join(" ");
}

function lookUp(word: string): string | undefined {
	return Object.prototype.hasOwnProperty.call(ENGLISH, word) ? ENGLISH[word] : undefined;
}

export function hasKorean(text: string): boolean {
	return /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(text);
}
