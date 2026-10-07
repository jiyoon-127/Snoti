# 작업 명세서 #20 — 스트릭 유지 동기부여 강화 (마일스톤 배지)

> 발표 피드백: "스트릭 유지 동기". 지금은 스트릭 숫자만 계속 보여줄 뿐, 특별한 날(3일/7일/30일 등)을 기념해주는 장치가 없어서 계속 쓸 이유가 약해요.

## 0. 확인된 현황 (검증 결과)

- `src/app/(main)/focus/complete/page.tsx`가 완료 직후 화면이고, `streakBefore`(완료 전 값, 쿼리 파라미터로 전달됨) → `streakAfter`(완료 후 값, `loadStreakInfo`로 다시 조회)를 "X일 → Y일" 형태로 이미 보여주고 있음 — 마일스톤 달성 여부를 "예전엔 없었는데 지금은 있다"로 정확히 판별할 수 있는 두 값이 이미 다 있음
- 마일스톤/배지 개념이나 관련 테이블은 프로젝트에 전혀 없음

## 1. 범위

**포함:**
1. 스트릭이 마일스톤(3/7/14/30/60/100일)을 새로 달성했을 때, `/focus/complete` 화면에서 평소보다 눈에 띄는 축하 표시
2. 마일스톤 숫자·문구는 상수로 관리 (DB 저장 불필요 — `streakBefore`/`streakAfter` 비교만으로 "방금 달성했는지" 계산 가능)

**포함 안 함:**
- 스트릭이 끊겼을 때 "복구권" 같은 보호 메커니즘(듀오링고 스타일 streak freeze) — 별도 스펙으로 다룰 만큼 정책 설계(복구권을 몇 개 주는지, 어떻게 얻는지)가 필요해서 이번 범위 밖
- 마일스톤 달성 이력을 DB에 남겨서 "내가 딴 배지 목록" 화면을 따로 만드는 것 — v0는 "그 순간 축하"만, 이력 화면은 반응 보고 다음 라운드에 고려
- 푸시 알림으로 마일스톤 축하 알림 보내기 — 스펙 #15 알림 인프라를 타면 되긴 하지만, 이번엔 `/focus/complete` 화면 안에서의 시각적 강조에 집중

## 2. 데이터 모델 변경

없음.

## 3. 로직 — `src/lib/scheduling/streakMilestones.ts` (신규, 순수 함수)

```ts
export const STREAK_MILESTONES = [3, 7, 14, 30, 60, 100] as const;

export type MilestoneResult = {
  reached: (typeof STREAK_MILESTONES)[number] | null; // 이번에 새로 달성한 마일스톤, 없으면 null
};

// streakBefore < milestone <= streakAfter 인 가장 가까운 마일스톤을 찾는다.
// (하루에 여러 마일스톤을 건너뛸 일은 사실상 없지만, 방어적으로 가장 낮은 것부터 확인)
export function checkMilestone(streakBefore: number | null, streakAfter: number): MilestoneResult
```
- `streakBefore`가 `null`(예: 처음 완료해서 이전 값을 모르는 경우)이면 `streakAfter`가 마일스톤 값과 정확히 같을 때만 달성으로 처리
- 로직이 단순해서 유닛 테스트로 먼저 검증하기 좋음(스펙 #10 진행 방식과 동일하게 `npx tsx`로 확인 후 화면에 연결 추천)

## 4. 화면/로직 — `src/app/(main)/focus/complete/page.tsx`

- `streakAfter`를 조회한 직후 `checkMilestone(streakBeforeValue, streakAfter)` 호출
- `reached`가 있으면:
  - 기존 "X일 → Y일" 박스 위나 대체 자리에 마일스톤 전용 카드 표시 (예: "🎉 첫 {N}일 연속 달성!" + 마일스톤별로 다른 한 줄 문구 — 3일="좋은 시작이에요", 7일="일주일 완주!", 30일="한 달 연속, 대단해요" 등 상수로 매핑)
  - 색상/이모지를 기존 emerald 톤보다 강조되게(`amber`/`gradient` 등) 별도 스타일로 구분해서 "평소와 다른 특별한 순간"이라는 게 시각적으로 느껴지게
- `reached`가 없으면 기존 화면 그대로 (변경 없음)

## 5. 수용 기준

- [ ] 스트릭이 3일이 되는 순간 `/focus/complete`에서 특별 축하 카드가 보인다
- [ ] 스트릭이 4일, 5일처럼 마일스톤이 아닌 날에는 기존과 동일한 화면이 보인다 (과하게 매번 축하하면 특별함이 사라짐)
- [ ] 7/14/30/60/100일도 각각 다른 문구로 축하 문구가 뜬다
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/app/(main)/focus/complete/page.tsx` — `streakBeforeValue`, `streakAfter` 이미 계산돼 있는 지점에 바로 붙이면 됨
- `src/lib/supabase/streak.ts`의 `calculateStreakDays` — 순수 함수를 신규 파일로 분리하는 패턴 참고 (같은 폴더 컨벤션)

## 7. 진행 방식
`checkMilestone` 순수 함수부터 유닛 테스트로 검증 → `/focus/complete`에 조건부 카드 추가. 위험도 낮고 화면 하나만 건드리는 작업이라 빠르게 끝낼 수 있어요.
