# 작업 명세서 #0 — AI API 비용 안 나가게 "목(mock) 모드" 추가

> 학기 시작 전 미리 개발하는 단계라, Claude API(유료) 호출은 당장 돈이 안 나가게 막아두고, 나머지 파이프라인(저장/화면 흐름)은 그대로 다 테스트할 수 있게 하는 작업이에요. **지금 진행 중인 다른 작업이 있다면, 그 작업에도 이 내용을 같이 적용해주세요.** (지금 시점엔 `/api/syllabus/analyze`가 여기 해당돼요.)

## 0. 참고 — 돈이 안 드는 부분

Supabase(DB, 로그인)는 이번 개발 단계 사용량으로는 무료 티어로 충분해서 걱정 안 하셔도 돼요. **돈이 나가는 건 Claude API를 호출하는 부분(강의계획서 분석, 앞으로 만들 빠른 입력 분석)뿐**이에요. 그래서 이번 작업은 딱 그 부분만 막아요.

## 1. 방식

`src/lib/anthropic.ts` 근처에 다음과 같은 플래그를 하나 추가해주세요:

```ts
// .env.local에 MOCK_AI=false 를 넣기 전까지는 기본적으로 목 모드로 동작한다.
// 학기 시작하고 실제로 Claude API를 쓸 준비가 되면 그때 MOCK_AI=false로 바꾸면 된다.
export const AI_MOCK_MODE = process.env.MOCK_AI !== "false";
```

그리고 Claude API를 호출하는 함수들(`src/lib/syllabus/extract.ts`의 `extractSyllabusCourse`, 앞으로 만들 `src/lib/quickadd/extract.ts`의 `extractQuickTask`) 맨 앞에서 이 플래그를 확인해서, 목 모드면 **실제 API를 호출하지 않고** 미리 정해둔 그럴듯한 가짜 결과를 바로 반환하도록 해주세요.

```ts
export async function extractSyllabusCourse(input: ...): Promise<SyllabusCourse> {
  if (AI_MOCK_MODE) {
    return MOCK_SYLLABUS_COURSE; // 아래 참고
  }
  // ...기존 실제 API 호출 코드
}
```

## 2. 목 데이터 만들기

- `src/lib/syllabus/extract.ts` 안(또는 같은 폴더의 `mockData.ts`)에 `MOCK_SYLLABUS_COURSE` 하나 정의: 과목명, 교수명, 중간/기말 날짜, 과제 2~3개, 평가 비율, 그리고 **명세서 #1에서 추가한 수업 요일/시간(`meetings`)도 몇 개 채워서** 실제 업로드한 것처럼 자연스럽게 동작하게 해주세요. 업로드할 때마다 살짝 다른 값이 나오게 하고 싶으면 랜덤 요소를 조금 섞어도 좋고, 그냥 고정값이어도 충분해요.
- 앞으로 명세서 #5(빠른 입력)를 진행할 때도 `extractQuickTask`에 같은 패턴으로 목 데이터를 넣어주세요 (이미 있는 `quickAddMocks.ts`의 `VOICE_EXAMPLE`/`PHOTO_EXAMPLE`을 그대로 재활용하면 편해요).

## 3. 확인할 것

- [ ] `.env.local`에 `MOCK_AI`를 아예 안 넣은 상태(기본값)에서 강의계획서 업로드 → 분석 → 검수 흐름이 실제 API 호출 없이 잘 동작함 (네트워크 탭이나 서버 로그로 Anthropic API 호출이 안 나가는지 확인)
- [ ] 여러 번 업로드해봐도 매번 정상적인 목 데이터가 나옴 (에러 안 남)
- [ ] 나중에 `.env.local`에 `MOCK_AI=false`를 추가하고 실제 `ANTHROPIC_API_KEY`가 있으면 진짜 API 호출로 바로 전환됨 (코드 수정 없이 환경변수만 바꿔서)

## 4. 진행 방식

- 지금 클로드코드가 다른 작업을 하고 있는 중이라면, 이 내용을 먼저 짧게 반영하고 나서 하던 작업을 이어가 달라고 요청해주세요.
- ".env.local에 아무것도 안 넣으면 자동으로 공짜 모드"라는 걸 사용자(코딩 초보자)가 헷갈리지 않게, 처음 실행했을 때 터미널이나 화면 어딘가에 "지금 AI 목 모드로 동작 중"이라는 표시를 살짝 남겨주면 더 좋아요 (필수는 아니에요).
