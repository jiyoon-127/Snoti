# 작업 명세서 #23 — 교수님/과목 난이도 반영 (자가 평가 기반 v0)

> 발표 피드백: "교수님 수업 강의평가 반영". 같은 과목이라도 교수님에 따라 과제량·난이도가 다른데, 지금 AI 배치는 모든 과목을 "평가 비율(%)"로만 우선순위를 매겨서 실제 체감 난이도를 반영 못 해요.

## 0. 확인된 현황 — 왜 "외부 강의평가 크롤링"은 안 되는가

- 에브리타임 같은 강의평가 서비스는 공식 공개 API가 없고, 로그인 세션이 필요한 비공개 커뮤니티 데이터라 스크래핑 시 이용약관 위반 소지가 큼
- 학교 자체 강의평가 시스템도 보통 재학생 로그인 뒤 학기 말에만 열람 가능해서, 실시간으로 가져올 안정적인 방법이 없음
- 설령 데이터를 구해도 "이 교수님 강의가 실제로 얼마나 어려운지"는 매 학기 달라질 수 있어서 정적 데이터의 신뢰도가 낮음

**그래서 외부 데이터를 끌어오는 대신, 사용자가 배치 결과를 겪으면서 스스로 남기는 "체감 난이도"를 반영하는 v0를 제안해요.** 실은 비슷한 데이터가 이미 한 군데 있어요 — `/focus/complete` 화면에 "오늘 집중 난이도"(쉬움/적당함/어려움) 선택지가 이미 있는데, 지금은 **선택만 하고 아무 데도 저장/반영이 안 되고 있어요.**

## 1. 범위

**포함:**
1. `/focus/complete`의 "오늘 집중 난이도" 선택 결과를 실제로 저장
2. 과목별로 누적된 체감 난이도 평균을 계산해서, AI 배치 시 "어려운 과목"에 더 넉넉한 학습 시간/우선순위를 주는 데 반영

**포함 안 함:**
- 외부 강의평가 사이트 연동/크롤링 — 위 이유로 이번 라운드 범위 밖
- 교수님별(같은 과목·다른 교수)로 세분화하는 것 — 지금 데이터 모델이 과목(`courses`) 단위라 교수님 구분까지 하려면 `professor` 컬럼과 묶어야 하는데, 일단 과목 단위로 시작

## 2. 데이터 모델 변경 — `supabase/migrations/0011_course_difficulty.sql`

```sql
alter table public.schedule_blocks
  add column perceived_difficulty smallint check (perceived_difficulty between 1 and 3); -- 1=쉬움 2=적당함 3=어려움
```
기존 `status`/`actual_minutes`처럼 완료 처리 시점에 같이 채워지는 컬럼으로 추가 (새 테이블 불필요, `schedule_blocks` 확장으로 충분).

## 3. 로직

### `src/lib/supabase/scheduleBlocks.ts`의 `completeScheduleBlock` 확장
- 시그니처에 `perceivedDifficulty?: 1 | 2 | 3` 추가, `status='completed'` 업데이트 시 같이 저장

### `src/lib/supabase/courseDifficulty.ts` (신규)
```ts
export async function loadCourseDifficulty(supabase: TypedClient): Promise<Map<string, number>>
```
- `course_id`별로 `perceived_difficulty` 평균을 계산해서 돌려줌 (표본 3건 미만인 과목은 제외 — 스펙 #12의 `duration_correction_factor` 최소 표본 기준과 같은 철학)

### `src/app/api/schedule/generate/route.ts` 반영
- `loadCourseDifficulty` 조회 → 과목별 평균 난이도(1~3)를 `estimatedMinutes`에 보정 계수로 곱함 (예: 난이도 평균 2.5 이상이면 `estimatedMinutes * 1.2`) — 스펙 #12의 `duration_correction_factor` 적용 방식과 동일한 패턴

## 4. 화면/로직

### `/focus/complete` — `src/app/(main)/focus/complete/page.tsx`
- 지금 `difficulty` state는 있지만 저장 로직이 없음 → "다음 일정 보기" 버튼을 누를 때(또는 난이도 선택 즉시) `completeScheduleBlock`에 `perceivedDifficulty` 같이 전달하도록 연결
- 주의: 지금 `handleComplete`(`/focus`)에서 이미 `completeScheduleBlock`을 호출해서 완료 처리가 끝난 상태로 `/focus/complete`에 들어옴 — 난이도는 그 이후에 선택하는 흐름이라, `completeScheduleBlock`을 한 번 더 호출(업데이트)하거나 별도의 작은 update 함수(`updatePerceivedDifficulty(supabase, blockId, value)`)를 새로 만드는 게 더 깔끔함. `blockId`를 `/focus/complete`로 쿼리 파라미터로 넘겨야 함(지금은 안 넘어오고 있어서 같이 추가 필요)

## 5. 수용 기준

- [ ] `/focus/complete`에서 난이도를 선택하면 실제로 DB(`schedule_blocks.perceived_difficulty`)에 저장된다
- [ ] 한 과목에 "어려움" 평가가 쌓이면, 이후 그 과목 과제의 `estimatedMinutes`가 실제로 더 길게 배치된다 (테스트로 확인 가능)
- [ ] 표본이 3건 미만인 과목은 보정 없이 기존 로직 그대로 동작한다
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/app/(main)/focus/complete/page.tsx`의 `difficulty` state — 지금 저장 안 되고 있는 부분
- `src/lib/supabase/scheduleBlocks.ts`의 `completeScheduleBlock`
- 스펙 #12(`user_scheduling_stats`, `duration_correction_factor`) — "표본 쌓이면 보정 반영" 같은 패턴을 그대로 재사용

## 7. 진행 방식
이미 화면에 있는 "난이도 선택" UI를 실제로 저장하는 것부터 시작(가장 쉬움) → 과목별 평균 계산 함수 → 배치 API에 반영, 순서로 진행. 외부 데이터 없이 시작할 수 있는 게 이 접근의 장점이라, 다른 항목들과 병행 가능해요.
