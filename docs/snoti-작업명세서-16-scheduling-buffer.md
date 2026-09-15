# 작업 명세서 #16 — 스케줄링 시 여유시간(버퍼) 고려

> 발표 피드백: "스케줄링 시 여유시간을 고려해야 한다." 지금 AI 배치(`placeStudyBlocks`)는 수업이나 다른 학습 블록이 끝나자마자 바로 다음 세션을 붙여서 배치할 수 있어요 — 쉬는 시간이나 이동 시간이 전혀 없어요.

## 0. 확인된 현황 (검증 결과)

`src/lib/scheduling/placeStudyBlocks.ts`의 `overlaps()` 함수:
```ts
function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}
```
경계가 정확히 맞닿는 경우(한 일정이 끝나는 시각 = 다음 일정이 시작하는 시각)는 "겹침"으로 안 보기 때문에, 수업이 11:15에 끝나면 학습 세션이 11:15에 바로 시작하도록 배치될 수 있어요. 실제로 `describeGap()` 함수에 "수업 직후 빈 시간을 활용해요"라는 문구가 이미 있는 걸 보면, 이런 "직후 배치"가 의도된 동작이었던 것으로 보여요 — 이번 스펙에서 그 사이에 최소 여유시간을 넣도록 바꿔요.

## 1. 범위

**포함:**
1. `placeStudyBlocks`가 슬롯을 찾을 때, 앞뒤로 붙어있는 다른 일정(수업/다른 학습 블록)과 최소 `bufferMinutes`만큼 간격을 두도록 변경
2. 기본 버퍼 값은 10분으로 고정 (v0는 사용자 설정 없이 고정값만 — 사용자별 조정은 다음 라운드)

**포함 안 함:**
- 사용자가 버퍼 시간을 직접 설정하는 UI (설정 화면에 슬라이더 추가 등) — 이번엔 고정값 10분으로 시작하고, 실제로 써보고 나서 필요하면 `preferred_daily_max_minutes`처럼 프로필에 컬럼 추가하는 방향으로 확장
- 이동 시간이 필요한 "장소" 개념 반영 (수업 간 실제 이동 거리 등) — 범위 밖

## 2. 데이터 모델 변경

없음 — `placeStudyBlocks.ts`의 순수 함수 로직만 바뀜, DB 스키마 변경 불필요.

## 3. 로직 — `src/lib/scheduling/placeStudyBlocks.ts`

```ts
const BUFFER_MINUTES = 10; // 앞뒤 일정과 최소 이만큼은 띄운다
```

`overlaps()` 판정 시, 비교 대상 구간(`busy` interval)의 양쪽에 `BUFFER_MINUTES`만큼 여유를 붙여서 겹침 검사를 한다:

```ts
function overlapsWithBuffer(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
  bufferMs: number
): boolean {
  return aStart < bEnd + bufferMs && bStart - bufferMs < aEnd;
}
```

`findAvailableSlot` 내부에서 `overlaps(...)` 호출을 `overlapsWithBuffer(..., BUFFER_MINUTES * 60 * 1000)`로 교체한다. `BUFFER_MINUTES`는 모듈 상단 상수라서 `SLOT_STEP_MINUTES`(30분) 탐색 루프와 자연스럽게 맞물려 동작한다.

주의: 버퍼는 "이미 확정된 일정(`fixedBlocks`)"과 "이번에 새로 배치한 세션들(`busy`에 누적됨)" 양쪽 모두에 적용돼야 한다 — 지금 구조상 `busy` 배열에 둘 다 들어가므로 자동으로 둘 다 적용된다. 즉, AI가 배치한 두 학습 세션 사이에도 10분 여유가 생긴다.

`describeGap()`의 "수업 직후 빈 시간을 활용해요" 판정(`interval.end === slotStart`)은 이제 정확히 맞닿는 경우가 나오지 않으므로, `interval.end + BUFFER_MINUTES * 60 * 1000 === slotStart` 같은 근사 비교로 같이 손봐야 문구가 계속 자연스럽다.

## 4. 화면/로직

화면 변경 없음. 배치 결과 화면(`/semester/schedule-preview`, `/ai` 결과 화면)에서 세션 사이 간격이 넓어진 게 자연스럽게 반영된다.

## 5. 수용 기준

- [ ] AI가 배치한 학습 세션이 수업 시작/종료 시각과 최소 10분 이상 떨어져서 배치된다
- [ ] AI가 배치한 학습 세션 두 개가 연속으로 붙는 경우(같은 날 여러 세션)에도 최소 10분 간격이 있다
- [ ] 기존 유닛 테스트(선호 시간대, 피로도 반영)가 여전히 통과한다 — 버퍼 추가로 기존 배치 결과의 "탐색 범위/충돌 판정" 자체가 깨지지 않는지 확인
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/lib/scheduling/placeStudyBlocks.ts`의 `overlaps()`, `findAvailableSlot()`, `describeGap()` — 전부 이 파일 안에서 끝나는 변경
- 스펙 #10 구현 시 만들었던 유닛 테스트 패턴(`npx tsx`로 돌리는 임시 스크립트) — 이번에도 버퍼가 실제로 동작하는지 먼저 순수 함수 레벨에서 검증하고 넘어가는 걸 추천

## 7. 진행 방식

범위가 작고 위험도 낮은 변경이에요. `overlapsWithBuffer` 추가 → 유닛 테스트로 "앞뒤 10분 간격 확인"부터 검증 → 통과하면 바로 반영. UI 변경이 없어서 별도 배포 절차도 필요 없어요.
