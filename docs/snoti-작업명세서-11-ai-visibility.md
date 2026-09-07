# 작업 명세서 #11 — AI가 하는 일 가시화 + "AI" 대신 기능으로 표현

> 발표 피드백: "AI가 하는 일이 드러나게 (사람이 하기 힘든 일을 AI가 한다는 부분)" + "'AI'라는 단어보다는 AI의 기능이 드러나야 한다." 지금은 "AI가 배치했어요"처럼 뭉뚱그려 표현하고, 실제로 몇 개의 과제·몇 개의 빈 시간 후보를 비교해서 이 결과를 골랐는지는 안 보여줘요. 이번 라운드는 (1) 배치 결과 화면에 "실제로 무슨 계산을 했는지"를 숫자로 보여주는 카드를 추가하고, (2) 앱 전체에서 "AI가 ~" 표현을 "무엇을 자동으로 했는지" 설명하는 문구로 바꾸는 거예요. 코드 로직 변경은 크지 않고, 대부분 응답 필드 하나 추가 + 카피(문구) 교체예요.

## 1. 범위

**포함:**
1. `placeStudyBlocks` 배치 결과에 "이번에 몇 개 과제를, 몇 개의 빈 시간 후보 중에서, 몇 개의 충돌을 피해서 배치했는지" 통계(`stats`) 추가
2. `/api/schedule/generate` 응답에 `stats` 필드 추가
3. 배치 결과 화면(`schedule-preview`)에 그 통계를 보여주는 "AI 작업 요약 카드" 신규 추가
4. 앱 전체에서 "AI가 ~" 식으로 뭉뚱그린 문구를 "무엇을 자동으로 했는지" 설명하는 문구로 교체

**포함 안 함:**
- 배치 알고리즘 자체의 로직 변경 (이번 라운드는 "보여주기"만 다룸 — 알고리즘은 그대로)
- 모든 화면의 카피를 한 번에 다 바꾸는 것 — 우선 사용자가 자주 보는 주요 화면(아래 4번 표) 위주로

## 2. 데이터 모델 변경

없음. 기존 `schedule_blocks.placement_reasons`를 그대로 쓰고, API 응답에 필드만 추가해요.

## 3. 배치 통계 계산 — `src/lib/scheduling/placeStudyBlocks.ts`

`PlacementResult`에 `stats` 필드 추가:

```ts
export type PlacementStats = {
  consideredTasks: number; // 이번에 배치를 시도한 과제/할일 개수
  candidateSlots: number; // 탐색한 빈 시간 후보 슬롯 총 개수 (busy와 안 겹치는지 확인한 횟수)
  conflictsAvoided: number; // 겹쳐서 건너뛴 슬롯 개수 (= "이미 있는 일정과 충돌 안 나게 피한 횟수")
};

export type PlacementResult = {
  placed: PlacedBlock[];
  unplaced: UnplacedTask[];
  stats: PlacementStats; // 신규
};
```

계산 방법: 기존 슬롯 탐색 루프(`for (let slotStartMin = ...)`) 안에서 슬롯을 하나 검사할 때마다 `candidateSlots += 1`, `hasConflict`가 true일 때 `conflictsAvoided += 1`을 누적하면 돼요. `consideredTasks`는 `sortedTasks.length` 그대로.

## 4. 화면/로직

### API 응답 확장
`src/app/api/schedule/generate/route.ts` — `placeStudyBlocks` 호출 결과의 `result.stats`를 응답에 그대로 포함:
```ts
return NextResponse.json({ placed: result.placed, unplaced: result.unplaced, stats: result.stats });
```

### AI 작업 요약 카드 (신규)
- `src/components/features/schedule/AIWorkSummaryCard.tsx` — 예: "과제 3개의 마감일·평가비율을 대조하고, 빈 시간 후보 42개 중 충돌 없는 조합을 계산했어요"
- 배치 결과를 보여주는 화면(`src/app/(main)/semester/schedule-preview/page.tsx` 및 관련 confirm 화면)에서, API 응답의 `stats`를 받아서 이 카드에 전달

### 카피 전면 교체 (우선순위 순)

| 위치 | 기존 표현(예시) | 변경 후(예시) |
|---|---|---|
| `src/app/(main)/ai/page.tsx` (빠른입력 분석 화면) | "AI 분석 중..." | "강의계획서에서 시험일·과제·평가비율 뽑는 중..." |
| `src/app/(main)/semester/schedule-preview` 관련 | "AI가 배치했어요" | "마감 임박순으로 빈 시간에 자동 배치했어요" |
| `src/app/(main)/home/calendar/rebalance/page.tsx` | "AI 재배치안" | "빈 시간을 찾아 다시 짠 일정" |
| 온보딩(`src/app/(onboarding)/**`) | "AI가 스케줄을 짜드려요" 류 | "빈 시간을 찾아 자동으로 채워드려요" |

정확한 위치는 `grep -rn "AI" src/app src/components`로 전수 조사 후, 사용자가 실제로 자주 보는 화면부터 순서대로 교체 권장. 완전히 "AI"라는 단어를 없애는 게 목표가 아니라(기술 설명이 필요한 곳은 남겨도 됨), 기능 이름 없이 "AI가 ~"로 뭉뚱그리는 표현만 골라서 바꾸는 거예요.

## 5. 수용 기준

- [ ] 배치 결과 화면에서 "AI 작업 요약 카드"가 실제 숫자(고려한 과제 수, 후보 슬롯 수, 피한 충돌 수)와 함께 보인다
- [ ] 표에 나열된 주요 화면들의 문구가 "무엇을 했는지"가 드러나는 표현으로 바뀌었다
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/lib/scheduling/placeStudyBlocks.ts` — 슬롯 탐색 루프 (통계 카운터 추가할 위치)
- `src/app/api/schedule/generate/route.ts` — 배치 API, 응답 필드 추가할 위치
- `src/app/(main)/semester/schedule-preview/page.tsx`, `src/app/(main)/semester/schedule-preview/confirm/page.tsx` — 배치 결과를 보여주는 화면들, 카드 삽입 위치
- `src/app/(main)/home/calendar/rebalance/page.tsx` — #8에서 만든 재배치 화면, 카피 교체 대상

## 7. 진행 방식

`stats` 계산은 순수 함수 변경이라 가장 먼저, 가장 쉽게 끝낼 수 있어요. 카피 교체는 기능이 아니라 문구만 바꾸는 작업이라 위험이 적으니, 클로드코드에게 "grep으로 찾은 목록을 먼저 보여달라"고 한 뒤 확인하고 나서 한 번에 바꾸게 하는 걸 추천해요.
