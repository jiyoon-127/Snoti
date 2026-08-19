# 작업 명세서 #4 — 집중 모드 완료/미완료 저장 + 스트릭 실연결

> 명세서 #1~#3까지 끝나면 홈 화면에 실제 study 블록이 보이고, 그걸 눌러서 `/focus`로 들어갈 수 있어요. 이번 작업은 "집중 모드를 끝냈을 때 그 결과가 실제로 저장되고, 스트릭 화면들이 그 기록을 보여주는 것"까지예요.

## 0. 지금 상태

- `src/app/(main)/focus/page.tsx`는 타이머 UI는 완성돼 있지만, `title`/`block`/`minutes` 쿼리 파라미터만 받고 **어떤 `schedule_blocks` row인지 식별할 방법이 없음** (blockId가 없음)
- 완료(`focus/complete`) / 미완료(`focus/incomplete`) 화면 모두 화면만 있고 **DB에 아무것도 저장 안 함**
- `streak_activity` 테이블은 만들어져 있지만 (`0001_init.sql`) 코드에서 전혀 사용 안 함
- `StreakCard`(홈), `WeekCheckRow`, `home/streak`, `semester/streak-record`의 `StreakHeatmap` 전부 **하드코딩된 숫자**(`streakDays: 8`, `STREAK_DAYS = 12`, `MAX_STREAK_DAYS = 27` 등)

## 1. 범위

**포함:**
1. `/focus`가 `blockId` 쿼리 파라미터를 받아서 완료/미완료 시 그 블록을 업데이트
2. 완료 시: `schedule_blocks.status = 'completed'`, `actual_minutes` 저장 + `streak_activity`에 오늘 날짜 기록(중복이면 무시)
3. 미완료 시: `schedule_blocks.status = 'incomplete'`, `actual_minutes` 저장 (스트릭 기록 안 함)
4. 현재 스트릭(연속 일수) 계산 함수 + 홈 대시보드, 스트릭 상세, 스트릭 기록 화면을 실데이터로 교체

**포함 안 함:**
- 미완료된 작업의 자동 재배치("남은 작업 자동 재배치" 배너는 UI 문구만 유지, 실제 재배치 로직은 명세서 #2 확장으로 나중에)
- 친구에게 스트릭 공유(이미 `navigator.share` API로 구현돼 있어서 백엔드 작업 불필요)

## 2. `src/lib/supabase/scheduleBlocks.ts`에 함수 추가

```ts
export async function completeScheduleBlock(
  supabase: TypedClient,
  blockId: string,
  actualMinutes: number
): Promise<void> {
  // schedule_blocks 업데이트 (status: 'completed', actual_minutes)
  // 성공하면 streak_activity에 오늘 날짜 upsert (unique(user_id, activity_date)라서 그냥 insert 시도하고 conflict는 무시)
}

export async function markScheduleBlockIncomplete(
  supabase: TypedClient,
  blockId: string,
  actualMinutes: number
): Promise<void> { ... }
```

## 3. `src/lib/supabase/streak.ts` (새 파일)

```ts
export type StreakInfo = {
  currentStreakDays: number;
  last7Days: { date: string; active: boolean; isToday: boolean }[];
};

export async function loadStreakInfo(supabase: TypedClient): Promise<StreakInfo> {
  // streak_activity에서 activity_date 전부(또는 최근 60일) 가져와서
  // 오늘부터 거꾸로 며칠 연속인지 계산 (하루라도 빠지면 중단)
  // last7Days는 WeekCheckRow에 그대로 꽂을 수 있는 모양으로 반환
}
```

- 스트릭 기록 화면(`semester/streak-record`)용 히트맵 데이터(`HeatmapWeek[]`)를 만드는 함수도 여기 추가하거나 별도로 분리해도 좋아요. 한 학기 전체 `streak_activity`를 주 단위로 묶어서 `peak`(예: 7일 모두 활동) / `active`(활동) / `rest`(비활동)로 매핑.

## 4. 화면 변경

### `src/app/(main)/focus/page.tsx`
- `searchParams`에 `blockId` 추가해서 읽기
- `handleComplete`: `completeScheduleBlock` 호출 후 `router.push`로 이동할 때 `blockId`도 같이 넘겨서 complete 화면에서 실제 스트릭을 다시 조회할 수 있게
- `handleMarkIncomplete`도 동일하게 `markScheduleBlockIncomplete` 호출

### `src/app/(main)/focus/complete/page.tsx`
- `STREAK_BEFORE = 11` 하드코딩 제거. 완료 처리 *전* 스트릭과 *후* 스트릭을 보여줘야 하니, `/focus`에서 완료 처리하기 직전에 `loadStreakInfo`로 "이전 스트릭"을 먼저 구해서 쿼리 파라미터로 넘기거나, 이 화면에서 `completeScheduleBlock` 호출 자체를 여기서 하는 방식으로 바꿔도 됨(둘 다 가능하니 더 자연스러운 쪽으로 클로드코드가 판단해서 진행)

### `src/components/features/home/StreakCard.tsx`, `home/page.tsx`
- `streakDays={8}` 하드코딩 제거 → `loadStreakInfo` 결과 사용

### `src/app/(main)/home/streak/page.tsx`, `WeekCheckRow.tsx`
- `STREAK_DAYS`, `YESTERDAY_STREAK_DAYS` 하드코딩 제거
- `WeekCheckRow`는 요일 라벨 + 활동 여부를 prop으로 받도록 변경(`days: { label: string; active: boolean; isToday: boolean }[]`)

### `src/app/(main)/semester/streak-record/page.tsx`
- `WEEKS`, `MAX_STREAK_DAYS`, `TOTAL_ACTIVE_DAYS`, `BREAK_COUNT` 실데이터로 교체

## 5. 수용 기준

- [ ] 홈에서 study 블록 클릭 → 집중모드 → "완료하기" 누르면 Supabase `schedule_blocks`에 `status='completed'`, `actual_minutes`가 채워짐 (대시보드에서 직접 확인)
- [ ] 같은 날 두 번째 블록을 완료해도 `streak_activity`에 오늘 날짜가 중복 저장되지 않음
- [ ] 미완료로 종료하면 `status='incomplete'`로 저장되고 스트릭은 늘지 않음
- [ ] 어제까지 연속 기록이 있는 상태에서 오늘 완료하면 스트릭이 +1 됨 / 하루라도 빠지면 0(또는 1)부터 다시 시작
- [ ] 홈 화면, `/home/streak`, `/semester/streak-record`에 표시되는 숫자가 전부 실제 `streak_activity` 기반
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/lib/supabase/courses.ts` — insert/select 패턴
- `src/app/(main)/focus/page.tsx`의 기존 타이머 상태 관리 (건드리지 않고 저장 로직만 추가)
- `supabase/migrations/0001_init.sql`의 `streak_activity` 테이블 정의 (컬럼 그대로 사용, 마이그레이션 추가 불필요)

## 7. 진행 방식

- 스트릭 계산(연속 일수 세기)은 로직이 헷갈리기 쉬운 부분이라, 날짜 배열 예시(예: "5/10, 5/11, 5/13에 활동함 → 오늘이 5/14면 스트릭은 며칠?")를 만들어서 직접 검증해보고 결과를 보여주면서 진행해주세요.
- `schedule_blocks` 업데이트와 `streak_activity` insert는 순서상 완료 처리 하나의 흐름 안에서 같이 일어나야 하니, 하나가 실패하면 사용자에게 자연스럽게 에러를 보여주도록 신경 써주세요 (지금 `semester/review/page.tsx`의 `saveError` 패턴 참고).
