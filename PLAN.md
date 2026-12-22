# editor-plus 구현 계획

기준 문서
- 기획 제안서: https://claude.ai/artifact/Y24CZmF2EusMkuyeQ2rZLa
- 툴바 디자인 문서: https://claude.ai/artifact/3cBJ5mbSD7MsyF3h8HM55b
- UI 디자인 문서: https://claude.ai/artifact/H83Rk4n1faX297KVkVWYPH (화면은 이 문서대로 만든다)

대상: Windows 데스크톱, Obsidian 기본 테마. `manifest.json`에 `isDesktopOnly: true`.
원칙: 설정은 `data.json`에만 저장하고 노트(.md)는 사용자가 툴바·키로 편집할 때만 바뀐다.

---

## 1. 기술 바탕

| 항목 | 선택 | 이유 |
|---|---|---|
| 언어·빌드 | TypeScript + esbuild (obsidian-sample-plugin 틀) | Obsidian 플러그인 표준 구성 |
| 편집기 연결 | CodeMirror 6 `ViewPlugin`, `Decoration`, `keymap` (`Prec.high`) | 라이브 프리뷰·소스 모드가 CM6 |
| 읽기 모드 | `registerMarkdownPostProcessor` | 정렬·a. 목록을 읽기 모드에서도 보이게 |
| 아이콘 | Obsidian 내장 `setIcon` / `getIconIds` (Lucide) | 디자인 문서 아이콘과 같음 |
| 명령 실행 | `app.commands.executeCommandById`, 목록은 `app.commands.commands` | 비공식 API. Commander·Editing Toolbar도 씀 |
| 설정 창 열기 | `app.setting.open()` + `openTabById('editor-plus')` | 비공식 API |
| 단위 테스트 | vitest (순수 함수만) | 목록 변환·정렬 표시·번호 스타일 계산 |
| 실제 확인 | 테스트 볼트에서 플러그인 로드 → 화면 확인(screen-cdp) | 결과를 눈으로 확인 |

## 2. 폴더 구조

```
src/
  main.ts                 플러그인 시작, 명령 등록, 모듈 연결
  settings/
    data.ts               설정 타입·기본값·불러오기/저장(debounce)
    SettingTab.ts         탭 틀(보기 설정 · 툴바 · 색)
    ViewTab.ts            보기 설정 탭 (도구 줄·눈금자·미리보기·구역·행)
    ToolbarTab.ts         툴바 탭 (목록·묶음·구분선)
    ColorTab.ts           색 탭
    controls.ts           슬라이더+숫자칸+↺ 행, 구역 접기 같은 공용 부품
  view/
    cssVars.ts            보기 설정 값 → CSS 변수
  toolbar/
    model.ts              도구·구분선·묶음 데이터, 기본 구성
    commands.ts           명령 목록 읽기, 실행, 켜짐 상태 확인
    render.ts             버튼·묶음·⋯ 그리기 (두 툴바 공용)
    TopToolbar.ts         위 고정 툴바 붙이기·떼기, 넘침, 읽기 모드 숨김
    DragToolbar.ts        드래그 툴바 (CM6 ViewPlugin)
    AddToolModal.ts       도구 추가 검색 창 (SuggestModal)
    IconModal.ts          아이콘·이름 창
  tools/
    color.ts              글자색·하이라이트 적용, 색 목록 팝업, 서식 브러시
    align.ts              %%center%% 표시, CM6 줄 장식, 읽기 모드 처리
    numberStyle.ts        a. i. A. 목록 그리기·입력·스타일 바꾸기
    listCycle.ts          • → 1. → ☐ 전환
    outliner.ts           Tab·옮기기·접기·Enter·Ctrl+A
styles.css                CSS 변수를 쓰는 규칙, 툴바·팝업 모양
tests/                    vitest
```

## 3. data.json 모양

```ts
interface Settings {
  view: {                       // 보기 설정. 없는 값은 테마 기본값
    font?: string; weight?: number; letterSpacing?: number; emphasisScale?: number;
    lineHeight?: number; paragraphGap?: number; indent?: number; firstLineIndent?: number;
    headings?: { [h in 1|2|3|4|5|6]?: { size?: number; top?: number; bottom?: number } };
    list?: { itemGap?: number; nestGap?: number; indentWidth?: number };
    quote?: { padding?: number; gap?: number };
    layout?: { width?: number; top?: number; bottom?: number };
    openSections: string[];     // 처음엔 ["text","paragraph"]
    previewText: string;        // 미리보기에서 고쳐 쓴 글
  };
  toolbars: { top: ToolItem[]; drag: ToolItem[] };
  colors: { id: string; name: string; hex: string }[];   // 기본 6색
  lastColor: { fg: string; hl: string };
}
type ToolItem =
  | { type: 'command'; commandId: string; icon?: string; name?: string }
  | { type: 'separator' }
  | { type: 'group'; icon: string; name: string; items: ToolItem[] };
```

## 4. 단계

각 단계는 git 워크트리의 브랜치 하나로 만든다. "완료 기준"을 그 단계의 테스트 볼트에서 직접 확인한 뒤 브랜치를 올리고 main으로 가는 PR을 연다. PR은 사용자가 GitHub에서 직접 합친다.

- 저장소: 비공개 https://github.com/tlatndms2-droid/obsidian-editor-plus (기본 브랜치 main)
- 테스트 볼트: 단계마다 워크트리 안 `editor-plus-test-vault-s{단계}/`(git 제외). 빌드는 `EP_TEST_VAULT=editor-plus-test-vault-s{단계} npm run build`로 그 볼트에 복사한다.
- 단계마다 세션 하나가 맡는다. 세션끼리 알게 된 것은 공유 메모 폴더에 `step{N}-notes.md`로 남긴다.

### 0단계 · 뼈대 (먼저, 혼자) — 완료, main
- 플러그인 틀, `manifest.json`(id `editor-plus`), git 시작, 테스트 볼트 준비
- `settings/data.ts`: 위 타입, 기본값, 저장 debounce(손 뗀 뒤 한 번)
- 설정 탭 틀: 맨 위 탭 세 개(보기 설정 · 툴바 · 색), 탭마다 빈 화면
- 명령 "editor-plus: 보기 설정 열기", "editor-plus: 툴바 설정 열기" (UI 문서 02쪽)
- **완료 기준**: Ctrl+P → "보기 설정" → Enter로 설정 창이 보기 설정 탭으로 열린다. 껐다 켜도 data.json 값이 남는다.

### 1단계 · 보기 설정 (0단계 뒤, 다른 단계와 동시에) — 완료, main
- `view/cssVars.ts`: 값 → `body`의 CSS 변수. `styles.css`가 `.markdown-source-view`, `.markdown-preview-view`에 적용
- 보기 설정 탭: 도구 줄 4칸, 눈금자(첫 줄·들여쓰기 끌기), 미리보기(고쳐 쓰기 가능), 구역 6개 접고 펼치기, 행(슬라이더·숫자칸·↺), 전체 기본값(확인 창)
- 숫자칸 범위 밖 → 끝값으로 맞추고 칸을 잠깐 빨갛게
- **완료 기준**(UI 문서 03·04쪽): 줄 간격을 끌면 미리보기와 뒤에 열린 노트가 끄는 대로 바뀐다. ↺는 그 항목만, 전체 기본값은 확인 뒤 모두 되돌린다. 노트 파일은 바뀌지 않는다.

### 2단계 · 툴바 핵심 (0단계 뒤) — 완료, main
- `toolbar/model.ts`: ToolItem, 기본 구성(위: 굵게·기울임 | 글자색·하이라이트 | 목록·번호 목록 / 드래그: 굵게·글자색·하이라이트), "처음 구성으로"
- `toolbar/commands.ts`: 모든 명령 목록, 실행, 아이콘 없는 명령 판별
- `AddToolModal`(검색·출처 표시·이미 넣은 것 ✓), `IconModal`(아이콘 찾기·이름·미리보기)
- 툴바 탭: 위/드래그 고르기, "지금 모습" 줄, 도구 행(끌기·연필·✕), 구분선, 묶음(끌어 넣기·펼치기), ✕ 뒤 5초 되돌리기 알림
- `toolbar/render.ts`: 버튼·묶음 ▾·구분선 그리기, 이름 풍선(0.5초)
- **완료 기준**(05·06쪽): 설정에서 아이콘 있는 명령은 바로, 없는 명령은 아이콘 창을 거쳐 들어가고, 끌어서 순서·묶음을 바꾸면 "지금 모습" 줄이 바로 바뀐다.

### 3단계 · 위 고정 툴바 (2단계 뒤) — 완료, main (PR #4, #6으로 합침)
- 열린 Markdown 탭마다 `.view-content` 위에 붙이기, 탭을 닫거나 플러그인을 끄면 떼기
- 편집 모드에서만 보이고 읽기 모드에서는 숨김
- 켜짐 상태: 커서 자리의 굵게·기울임 등 (CM6 문법 트리)
- 넘침: ResizeObserver로 오른쪽부터 ⋯ 안으로, + 는 ⋯ 맨 아래
- + → AddToolModal(위 고정 툴바로), 버튼 오른쪽 클릭 메뉴
- **완료 기준**(08쪽): 그림 그대로 보이고, 창을 좁히면 ⋯로 들어가고, 읽기 모드로 바꾸면 사라진다.

### 4단계 · 드래그 툴바 (2단계 뒤, 3단계와 동시에) — 완료, main (PR #5, #6으로 합침)
- CM6 ViewPlugin: mouseup / Shift 키를 뗄 때 선택이 있으면 `coordsAtPos`로 선택 아래에 띄움
- 아래 공간이 없으면 선택 위로. 스크롤을 따라가고 화면 밖이면 숨김
- 사라지는 때: 입력, Esc(선택은 남김), 선택 풀림, 도구가 하나도 없음
- Claudian 칸(선택 위)과 겹치지 않는지 확인
- **완료 기준**(09쪽): 끄는 동안은 안 뜨고, 놓으면 선택 아래에 뜨고, 위 네 경우에 사라진다.

### 5단계 · 색과 서식 브러시 (2단계의 render 뒤) — 완료, main (PR #3, #6으로 합침)
- 색 탭: 목록(끌기·이름·✕), 색 추가 → 색 고르기 창, 기본 색으로
- 색 버튼: 누르면 색 목록 팝업(색 지우기 · 색 등록 › → 색 탭), 고르면 적용하고 막대 색을 마지막 색으로
- 표기: easy markdown 설정을 따름 (아래 "확인할 것" 1)
- 서식 브러시: 같은 버튼 두 번 → 켜짐(테두리), 켜진 동안 고르면 바로 칠하고 드래그 툴바는 안 띄움, Esc나 다시 누르면 끔
- **완료 기준**(07·10쪽): 같은 색 목록이 글자색·하이라이트에 나오고, 브러시로 세 곳을 연달아 칠한 뒤 Esc로 끈다.

### 6단계 · 편집 도구 (0단계 뒤, 동시에) — 완료, main (PR #2, #6으로 합침)
- `align.ts`: 줄 끝 `%%center%%`(left/right/justify) 붙이기·바꾸기·빼기, CM6 줄 장식, 읽기 모드 처리. 정렬 묶음 기본 구성
- `numberStyle.ts`: `a.` `i.` `A.` 입력 시 목록으로 그리기, Enter로 이어 쓰기, 목록 전체 스타일 바꾸기 메뉴
- `listCycle.ts`: 고른 줄·커서 목록을 • → 1. → ☐ 차례로. 체크한 줄은 체크 유지
- 순수 함수는 vitest로 먼저 테스트
- **완료 기준**(11쪽): 세 도구를 툴바에 넣었을 때 그림대로 동작하고, 노트에 남는 글이 문서와 같다.

### 7단계 · 목록 키보드 동작 (0단계 뒤, 동시에) — 완료, main (PR #1, #6으로 합침)
- Tab / Shift+Tab, Ctrl+Shift+↑↓, Ctrl+↑↓ 접기, Enter 동작, Ctrl+A 두 단계, 커서가 글머리 앞으로 가지 않게
- outliner 플러그인과 키가 겹치므로, 이 단계를 확인할 때 outliner를 끈다
- **완료 기준**(12쪽): 하위 항목이 함께 움직이고, 키 표의 동작이 모두 된다.

### 8단계 · 마무리 — 3~7단계 PR이 모두 합쳐진 뒤 — 완료, main (PR #7)
- 다크 테마에서도 툴바·팝업이 자연스러운지 확인(색 변수만 썼는지)
- 플러그인 끄기 → 넣은 모양이 빠지고, 다시 켜면 돌아오는지
- editor-width-slider 삭제, outliner 끄기 (사용자가 직접)
- **완료 기준**: 1~7단계 완료 기준을 한 번에 다시 확인.

### 9단계 · Easy Markdown 합치기 (8단계 뒤) — 완료, main (PR #8)
easy markdown 플러그인(실제 볼트 `.obsidian/plugins/easy-markdown`, 0.3.0, 만들다 멈춘 상태)의 꾸밈 기능을 짧은 표기로 다시 정해 editor-plus에 넣는다. 결정 화이트보드: https://claude.ai/artifact/XohHa1jvBzqyNYuJTfVYMq · 기능 정리 문서: https://claude.ai/artifact/2KxDt8CJFBg9BYstpseoYc

정한 것(2026-12-18):

| 기능 | 예전 표기 | 새 표기 |
|---|---|---|
| 글자색 | `{{#hex:글}}` | `!!●글!!` |
| 하이라이트 | `{{#hex=글}}` | `==●글==` |
| 형광펜 | `{{#hex~글}}` | 하이라이트에 합침. 배경 전체/아래 절반은 설정에서 고름 |
| 밑줄 | `{{#hex_글}}` | `__●글__` |
| 윗주 (단어 위 작은 글씨) | `{#hex:단어\|글씨}` | `{단어\|뜻}` (색이 필요하면 `{●단어\|뜻}`) |
| 툴팁 | `{#hex:단어?설명}` | `{단어?설명}` |
| 진행 막대 | `{70%}` | `{70%}` |

- ●은 화면에 보이는 모양이다. 노트에는 색 코드가 남고, 화면에는 색 동그라미 하나로만 보인다.
- 중첩할 수 있다. 예: `!!●==●글==!!`(글자색 + 하이라이트).
- 기호(`!!` `==` `__`)를 치거나 단축키를 누르면 커서 아래에 색 메뉴(기본값·빨간색…)가 뜬다. ●을 누르면 같은 메뉴로 색을 다시 고른다.
- 메뉴에서 고르지 않고 닫는 기호까지 치면 기본색이 노트에 들어간다. 기본색은 툴바에서 글자색·하이라이트·밑줄마다 따로 고른다. 5단계의 "툴바 색 팝업으로 칠하기"는 이 방식으로 바꾼다.
- 색 정보가 붙은 것만 꾸밈으로 읽는다. `정말!!`은 보통 글, 색 없는 `==글==`는 기본 하이라이트. `__`는 밑줄 전용이고 굵게는 `**`만 쓴다.
- 색은 팔레트 이름이 아니라 색 코드로 저장한다. 팔레트를 고쳐도 이미 쓴 글의 색은 그대로다.
- 예전 표기도 계속 읽어서 그려 준다. 원할 때 명령 한 번으로 새 표기로 바꾼다.
- 일곱 기능 모두 넣고, 캔버스 안에서도 보여야 한다.
- Obsidian(PC) 안에서만 보면 된다. 모바일·다른 앱에서 기호가 보여도 괜찮다.
- 설정·명령에서 부르는 이름: Easy Markdown

- 노트 파일에 적히는 색 정보는 `#색코드:` 모양이다. 예: `==#f5d33b:글==`, `!!#e5534b:==#f5d33b:글==!!`, `{#e5534b:단어|뜻}`. 편집 화면에서는 이 부분이 늘 ● 하나로만 보이므로 사용자가 직접 칠 일은 없다(커서가 들어가도 `==●글==`로 보임).

- 단축키: 글자색 Ctrl+Shift+C · 하이라이트 Ctrl+Shift+H · 밑줄 Ctrl+U · 윗주 Ctrl+Shift+R · 툴팁 Ctrl+Shift+D · 진행 막대 Ctrl+Shift+B. 글을 고른 채로 누르면 감싸고 색 메뉴를 띄우고, 고른 글이 없으면 빈 기호 한 쌍을 넣고 커서를 그 사이에 둔 뒤 색 메뉴를 띄운다. 실제 볼트의 다른 단축키와 겹치는지는 만들 때 확인한다.

- **완료 기준**: 일곱 기능을 새 표기로 쓰고 중첩했을 때 편집·읽기 모드와 캔버스에서 그려지고, 기호·단축키·● 클릭으로 색 메뉴가 뜨며, 예전 표기 노트도 그대로 보인다.

### 10단계 · 써 보고 고치기 (9단계 뒤) — 완료, main (PR #9)
화면 제안서: https://claude.ai/artifact/JxiwLryhx5DoydcCNqXMpo

정한 것(2026-12-22):
- 하이라이트·글자색 버튼을 누르면 골라져 있는 색으로 바로 칠한다. 색을 바꾸면 그 색으로 바뀐다.
- 서식 브러시를 없앤다(5단계에서 만든 것).
- 윗주·툴팁·진행 막대의 입력을 예전 easy-markdown 0.3.0처럼 되돌린다. 9단계에서 빠진 것이다. 노트에 적히는 표기는 그대로 둔다.
  - 윗주: 단어를 고르고 단축키를 누르면 바로 윗주 모양이 되고, 단어 위 칸에 커서가 들어간다. 빈 칸에는 "작은 글씨 입력"이 흐리게 보인다.
  - 툴팁: 설명을 말풍선 안에 바로 쓴다. 빈 칸에는 "설명 입력"이 흐리게 보인다.
  - 진행 막대: 숫자를 그 자리에서 고친다. 막대를 눌러도 숫자를 고칠 수 있다.
  - Enter나 Esc로 끝내면 커서가 뒤로 나간다. 윗주·툴팁은 비워 두면 단어만 남는다. 다시 누르면 그 자리에서 고친다.

제안서의 결정(2026-12-22, 모두 추천안):

| 번호 | 정한 것 |
|---|---|
| 1-1 | 버튼을 누르면 칠하면서 색 목록도 연다. 목록은 바탕을 누르거나 Esc까지 열려 있다. |
| 1-2 | 이미 칠한 글에서 다시 누르면 그대로 두고 색 목록만 연다. 지우기는 목록의 "색 지우기". |
| 2-1 | 도구 추가 창을 "작성 도구"와 "명령어" 두 탭으로 나눈다. |
| 2-2 | 작성 도구 45개는 여섯 묶음의 아이콘 칸으로 보인다. 누르면 넣고 다시 누르면 뺀다. |
| 3 | 설정에 Easy Markdown 탭을 만든다: 기능마다 켜기/끄기, 단축키, 모양. 기호는 바꾸지 않는다. |
| 4 | 단축키가 겹치면 무엇과 겹치는지 알려 주고 저장한다. Obsidian 설정 › 단축키와 같은 값을 쓴다. |

- **완료 기준**: 위 결정과 되돌리기로 한 입력이 테스트 볼트에서 실제 입력으로 되고, 9단계의 꾸밈이 전처럼 보인다.

### 11단계 · Easy Markdown 직접 등록 — 보류 (2026-12-22)
감싸는 꾸밈은 사용자가 설정에서 직접 등록하고, 윗주처럼 어려운 모양은 클로드가 등록 파일로 만들어 넣는 방식. 의견만 나눴고 시작하지 않았다.

### 12단계 · 커서 자리 툴바와 온라인 아이콘 (10단계 뒤) — 완료, main (PR #10)
정한 것(2026-12-22):

커서 자리 툴바
- 드래그로 뜨는 동작은 그대로 두고, 고른 글이 없어도 단축키(기본 Ctrl+Shift+E, 명령 "커서 자리에 툴바 열기")와 우클릭으로 드래그 툴바를 불러낸다. 커서만 있다고 저절로 뜨지는 않는다.
- 우클릭하면 Obsidian 메뉴는 그대로 뜨고 툴바가 그 위에 같이 뜬다. 위에 자리가 없으면 메뉴 아래나 옆에 둔다.
- 커서가 놓인 단어를 고른 것처럼 다룬다. 단어는 도구를 누른 때에 고른다(미리 골라 두면 이어서 치는 글이나 붙여넣기가 단어를 지운다).
- 진행 막대·가로줄·각주·첨부 파일은 단어를 고르지 않고 커서 자리에 넣는다. 앞의 둘은 고른 글을 지우고 넣기 때문이다.
- Esc, 바깥 누르기, 글 입력, 커서 옮기기, 우클릭 메뉴에서 고르기로 사라진다.

온라인 아이콘
- 아이콘 창에 "내 아이콘"과 "온라인에서 찾기" 탭을 둔다. Iconify 공개 API(https://iconify.design/docs/api/)에서 Tabler(MIT)·Lucide(ISC)·Phosphor(MIT)만 찾는다.
- 쓰는 동안에는 보내지 않고 Enter나 "찾기"를 눌렀을 때만 찾는다. 보내는 것은 검색어와, 결과를 그리려고 묻는 아이콘 이름뿐이다.
- 누른 아이콘은 그림까지 `data.json`의 `icons`에 저장하고 `ep-모음-이름`으로 등록한다. 켤 때 툴바보다 먼저 등록해서 인터넷이 없어도 보인다.
- 받은 SVG는 허용한 그림 요소와 속성만 남기고, 색은 테마 색으로 바꾼다. 읽을 수 없는 모양이면 통째로 버린다.
- 자주 쓰는 한국어 말은 영어로 바꿔 찾는다. 모르는 한국어면 보내지 않고 영어로 써 달라고 한다.
- SVG 붙여넣기·파일로 넣기, 받은 아이콘 지우기는 만들지 않았다.

- **완료 기준**: 두 방법으로 불러낸 툴바로 커서가 놓인 한글 단어를 칠하고, 온라인에서 받은 아이콘이 다시 켠 뒤에도 툴바에 보인다.

## 5. 순서와 동시 진행

```
0 뼈대 ─┬─ 1 보기 설정 ─────────────────────┐
        ├─ 2 툴바 핵심 ─┬─ 3 위 고정 툴바 ──┤
        │               ├─ 4 드래그 툴바 ───┼─ 8 마무리
        │               └─ 5 색·브러시 ─────┤
        ├─ 6 편집 도구 ─────────────────────┤
        └─ 7 목록 키보드 ───────────────────┘
```
- 0단계 다음에 1·2·6·7을 워크트리 네 개로 동시에 진행할 수 있다.
  (실제로는 1·2단계를 main에서 차례로 만들었고, 6·7단계는 3·4·5단계와 함께 시작했다.)
- 2단계가 끝나면 3·4·5를 동시에 진행한다.
- 6단계 도구가 툴바에 들어가는 확인은 3·4단계가 합쳐진 뒤에 한다.

## 6. 위험과 대응

| 위험 | 대응 |
|---|---|
| 비공식 API(`app.commands`, `app.setting`)가 업데이트로 바뀜 | 한 파일(`commands.ts`, 설정 열기)에만 모아 두고, 실패하면 알림을 띄움 |
| `a.` `i.` 목록은 마크다운 표준이 아님 | 노트에는 친 글자 그대로 두고 보기에서만 목록처럼 그림 |
| `%%center%%`가 소스 모드에서 보임 | 소스 모드에서는 그대로 보이게 둠(숨기는 건 라이브 프리뷰·읽기 모드) |
| 드래그 툴바와 Claudian 칸 겹침 | 툴바는 늘 선택 아래, 위로 뒤집을 때만 Claudian 칸 높이만큼 더 띄움 |
| outliner와 키 충돌 | 7단계 확인 때 outliner를 끄고, 합친 뒤 outliner를 지움 |

## 7. 확인할 것 (시작 전에 답이 필요)

1. "easy markdown 설정"이 무엇인지: 플러그인 이름인지, 글자색 표기를 정하는 다른 설정인지 (5단계 표기에 필요)
   → 답(2026-12-18): 플러그인 이름. 5단계에서 그 플러그인이 쓰는 글자색 표기를 따른다.
2. 테스트 볼트: 실제 볼트 복사본을 쓸지, 새 테스트 볼트를 만들지
   → 답(2026-12-18): 새 테스트 볼트. 프로젝트 안 `editor-plus-test-vault/`(git 제외)에 만든다. 다른 연습 볼트와 이름이 겹치지 않게 이 이름을 쓴다.
3. 진행 방식 (2026-12-18)
   → 답: 3~7단계는 워크트리 세션으로 동시에 진행하고 각 단계는 PR로 끝낸다. 저장소는 비공개로 만들고, PR 합치기는 사용자가 직접 한다.

## 8. 진행 상황 (2026-12-18)

진행 상황 화이트보드: https://claude.ai/artifact/XTGuJ5Pg92TC73MKhzfdNo (단계 상태가 바뀌면 함께 고친다)

| 단계 | 상태 | 어디 |
|---|---|---|
| 0 뼈대 | 완료 | main |
| 1 보기 설정 | 완료 | main |
| 2 툴바 핵심 | 완료 | main |
| 3 위 고정 툴바 | 완료 | https://github.com/tlatndms2-droid/obsidian-editor-plus/pull/4 |
| 4 드래그 툴바 | 완료 | https://github.com/tlatndms2-droid/obsidian-editor-plus/pull/5 |
| 5 색·브러시 | 완료 | https://github.com/tlatndms2-droid/obsidian-editor-plus/pull/3 |
| 6 편집 도구 | 완료 | https://github.com/tlatndms2-droid/obsidian-editor-plus/pull/2 |
| 7 목록 키보드 | 완료 | https://github.com/tlatndms2-droid/obsidian-editor-plus/pull/1 |
| 8 마무리 | 완료 | https://github.com/tlatndms2-droid/obsidian-editor-plus/pull/7 |
| 9 Easy Markdown 합치기 | 완료 | https://github.com/tlatndms2-droid/obsidian-editor-plus/pull/8 |
| 10 써 보고 고치기 | 완료 | https://github.com/tlatndms2-droid/obsidian-editor-plus/pull/9 |
| 11 Easy Markdown 직접 등록 | 보류 | |
| 12 커서 자리 툴바·온라인 아이콘 | 완료 | https://github.com/tlatndms2-droid/obsidian-editor-plus/pull/10 |

합치기: PR끼리 `src/main.ts`·`styles.css`가 겹쳐서, 다섯 브랜치를 충돌을 푼 상태로 합친 PR #6(https://github.com/tlatndms2-droid/obsidian-editor-plus/pull/6)으로 main에 합쳤다(#1~#5도 합쳐짐). #6에서 브러시가 켜진 동안 드래그 툴바가 뜨지 않게 연결했고, 실제 마우스·키 검수에서 나온 `a.` 목록 키, 목록 전환 하위 번호, 글자 목록 옮기기 번호를 고쳤다.

8단계 확인(2026-12-18): 다크 테마에서 위·드래그 툴바, 색 팝업, 설정 세 탭이 자연스럽다(직접 쓴 색은 색 고르기 판의 그라데이션뿐). 플러그인을 끄면 툴바·글머리 모양·정렬·CSS 변수·명령이 모두 빠지고 켜면 돌아온다. 1~7단계 완료 기준을 실제 마우스·키로 다시 확인했다. 껐다 켤 때 툴바에 넣은 편집 도구 아이콘이 물음표로 나오던 것을 고쳤다(명령을 툴바보다 먼저 등록).
남은 일(사용자): 실제 볼트에서 editor-width-slider 삭제, outliner 끄기.

9단계 확인(2026-12-18): 테스트 볼트에서 실제 키보드·마우스로 기호 입력 색 메뉴, 기본색, 중첩, ● 다시 고르기, 단축키, 툴바 색 바꾸기, 읽기 모드, 툴팁 풍선, 다크 테마를 확인했다. 검수에서 나온 두 가지를 PR #8에서 고쳤다: 글자 바로 뒤에 친 `!!` `==` `__`에는 메뉴를 띄우지 않음, editor-plus가 켜진 동안 Obsidian 1.15 자체 하이라이트 색 메뉴(`==🔴글==`)를 막음(공개 API가 아니라 Obsidian이 바뀌면 다시 같이 뜰 수 있음). 한글 조합 중 기호 입력은 실제 키로 확인하지 못했다.
남은 일(사용자): 실제 볼트에서 예전 easy-markdown 플러그인 끄기. 단축키 겹침 정리(Ctrl+Shift+C Claudian, Ctrl+Shift+H sidebar-highlights, Ctrl+U 예전 easy-markdown).

12단계 확인(2026-12-22): 테스트 볼트에서 CDP 마우스·키 입력으로 단축키·우클릭 툴바, 단어에 굵게·글자색·하이라이트·밑줄·윗주·툴팁, 줄 도구, 우클릭 메뉴 항목, 창 아래쪽에서 뒤집기, 캔버스 카드 편집, 기존 드래그·색 바꾸기·윗주 입력을 확인했다. 아이콘은 실제로 검색해 받고, 플러그인을 껐다 켜고 창을 새로 읽은 뒤에도 툴바에 보였다(켤 때 밖으로 나간 요청 0개). 밝은 테마와 어두운 테마를 화면으로 봤다. 연결 끊김 안내는 요청을 가로채 실패시켜 확인했다.
단축키 겹침: 실제 볼트에서 Ctrl+Shift+E는 `editor:toggle-source`(라이브 프리뷰·소스 모드 전환)에 걸려 있다. 대신 쓸 키로 Ctrl+Shift+X가 비어 있다.
사용자가 고치라고 해서 고친 것(2026-12-22): 캔버스 카드 안에서 글을 드래그해도 툴바가 뜬다. 마우스를 누른 때의 문서에서 놓는 것을 듣는다. 카드에 떠 있는 동안에는 캔버스를 옮기거나 확대해도 따라간다.
실제 마우스 확인(2026-12-22, computer use): 카드와 노트에서 드래그, 단축키, 우클릭, 하이라이트·굵게, 바깥 클릭을 확인했다. 이때 CDP 시험에서 못 본 것을 찾아 고쳤다: 빠르게 우클릭하면 커서 이동이 `contextmenu`보다 늦게 와서 툴바가 바로 닫혔고, 메뉴가 떠 있을 때 창 포커스가 빠지면 툴바만 닫혔다. 떼어 낸 창의 캔버스는 사용자가 되는 것을 확인했다. 한글 조합 중 Enter 검색은 확인하지 못했다.
