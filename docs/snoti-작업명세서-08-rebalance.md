# 작업 명세서 #8 — 미완료 일정 재구성 (실제 재배치 연결)

> 집중 모드에서 "미완료로 종료"를 누르면 지금은 `/focus/incomplete` 화면에 "남은 1시간 30분을 내일 오후 4시에 재배치"라는 **고정 문구**만 보여주고, 확인 버튼을 눌러도 아무것도 저장되지 않아요. 캘린더의 충돌 배너(`ConflictBanner`)도 마찬가지로 항상 똑같은 가짜 문구가 뜨는 상태예요. 이번 라운드는 이 두 화면이 실제 `schedule_blocks` 데이터를 보고 진짜로 재배치하도록 연결하는 거예요. 다행히 명세서 #5(quickadd)에서 만든 "미리보기 → 확정" 패턴(`previewQuickTaskPlacement`/`confirmQuickTask`)이 거의 똑같이 재사용돼요.

## 1. 범위

**포함:**
1. `/focus`에서 "미완료로 종료"를 누를 때 `/focus/incomplete`로 이동하면서 `blockId`도 함께 전달 (지금은 안 넘어가고 있어요)
2. `/focus/incomplete` 진입 시 `blockId`가 있으면, 실제로 "남은 시간을 어디에 넣을 수 있는지" 계산해서 보여주기 (하드코딩된 "1시간 30분" / "내일 오후 4시" 대신)
3. "확인하고 재배치" 버튼을 누르면 실제로 새 study 블록을 `schedule_blocks`에 생성
4. `/home/calendar`의 충돌 배너 — 지금은 항상 고정 문구로 뜨는데, 오늘 일정 중 실제로 시간이 겹치는 두 블록이 있을 때만 뜨도록 변경
5. 충돌 배너에서 "재배치"를 선택하면 실제 블록 정보(`blockId`)를 들고 `/home/calendar/rebalance`로 이동
6. `/home/calendar/rebalance` 화면이 쿼리로 받은 `blockId` 기준으로 실제 재배치안을 계산해서 보여주고, "이대로 확정" 시 실제로 저장
7. (안전 조치) `loadStreakInfo`, `loadScheduleBlocks`, `loadScheduleBlockById` 같은 조회 함수들이 지금 Supabase의 RLS(행 단위 접근 제어)에만 의존해서 "내 것만" 걸러지고 있는데, 이번에 관련 코드를 손보는 김에 `.eq("user_id", 현재 사용자 id)` 조건을 명시적으로 추가해서 더 안전하게 만들기

**포함 안 함:**
- "직접 수정"(수동으로 시간 골라서 배치) — 버튼은 그대로 두되 지금처럼 캘린더로 돌아가는 정도로만 (실제 수동 편집 UI는 다음 라운드)
- 3개 이상의 일정이 동시에 겹치는 복잡한 경우 — 이번엔 "겹치는 쌍 하나"만 처리

## 2. 데이터 모델 변경

**없음.** `schedule_blocks` 테이블 그대로 사용해요. 새 마이그레이션 필요 없어요.

## 3. 먼저 알아야 할 것 — "남은 시간"을 어떻게 계산할지

예상 시간(estimated)보다 실제로 더 오래 썼는데도 "미완료"로 끝났다면, "남은 시간 = 예상 − 실제"가 음수가 나올 수 있어요(이미 예상보다 많이 썼으니까). 완벽하게 계산할 방법이 없어서, 이번 라운드는 이렇게 단순하게 처리해주세요:

- 실제 시간이 예상 시간보다 적게 지나서 끝났으면 (예: 예상 60분인데 40분만 하고 그만둠): 남은 시간 = 예상 − 실제
- 실제 시간이 예상 시간을 이미 넘겼으면: 그냥 "마무리용" 고정값 30분으로 재배치 (완벽하진 않지만, 사용자가 "왜 다 못 했나요" 이유를 골랐으니 다음 라운드에서 더 정교하게 다룰 수 있어요)

## 4. 화면/로직

### `src/app/(main)/focus/page.tsx`
`handleMarkIncomplete` 함수 안, `/focus/incomplete`로 이동시키는 `router.push(...)` 쿼리에 `blockId`를 추가해주세요 (완료 쪽 `handleComplete`는 이미 이렇게 하고 있으니 그대로 따라하면 돼요).

### 새 함수 — 재배치 미리보기/확정
`src/lib/supabase/scheduleBlocks.ts`에 추가하거나, 새 파일 `src/lib/scheduling/rebalance.ts`를 만들어도 좋아요.

```ts
export async function previewRebalance(
  supabase: TypedClient,
  input: { blockId: string; remainingMinutes: number }
): Promise<{ placed: PlacedBlock[]; unplaced: boolean }>
```

동작:
1. `loadScheduleBlockById`로 원래 블록 조회 (제목/과목 유지용)
2. `loadSemester`로 학기 기간 조회
3. **원래 블록을 제외한** 나머지 `schedule_blocks`를 "이미 확정된 시간(busy)"으로 가져오기 (재배치 대상 블록 자기 자신은 겹침 계산에서 빼야 해요 — 안 그러면 "자기 자신과 겹친다"고 판단해서 못 배치해요)
4. `placeStudyBlocks`를 원래 블록의 제목/과목으로 재사용해서 새 시간대 계산. 마감일은 `quickTasks.ts`의 `previewQuickTaskPlacement`처럼 "오늘 + 며칠" 정도로 넉넉하게 잡으면 돼요.

```ts
export async function confirmRebalance(
  supabase: TypedClient,
  input: { originalBlockId: string; placed: PlacedBlock[] }
): Promise<void>
```
- 새 블록들을 `saveScheduleBlocks`로 저장
- 원래 블록은 지우지 않고 그대로 둠 (`status='incomplete'` 기록이 리포트/기록에 남아있어야 하니까)

### `/focus/incomplete` 화면
- `blockId` 쿼리 파라미터를 추가로 받기
- 진입 시 `blockId`가 있으면 `previewRebalance` 호출해서 실제 제안 시간을 보여주기
- "확인하고 재배치" → `confirmRebalance` 호출 후 홈으로 이동
- `blockId`가 없으면 (예전 링크로 들어온 경우 등) 지금처럼 안내 문구만 보여주고 저장은 스킵

### `/home/calendar` 충돌 감지
- `loadScheduleBlocks`로 오늘 블록을 불러온 뒤, 시간이 겹치는 두 블록을 클라이언트에서 찾기 (겹치는 게 있으면 그중 `tone === "study"`인 쪽을 재배치 대상으로 — class/personal 블록은 고정된 일정이라 옮기지 않아요)
- 겹치는 쌍이 있을 때만 `ConflictBanner`를 실제 제목/시간으로 표시. 없으면 배너 자체를 안 보여주기 (지금의 `resolved=1` 파라미터로 숨기는 방식은 그대로 두되, 애초에 겹치는 게 없으면 처음부터 안 뜨게)
- "재배치" 선택 시 `/home/calendar/rebalance?blockId=<study 블록 id>`로 이동

### `/home/calendar/rebalance` 화면
- `blockId` 쿼리로 받아서 `previewRebalance` 호출 (`remainingMinutes`는 그 블록의 원래 길이만큼)
- "이대로 확정" → `confirmRebalance` 실행 후 `/home/calendar?resolved=1`로 이동
- "다시 배치" → `previewRebalance` 다시 호출
- "직접 수정" → 지금처럼 그냥 캘린더로 이동 (기능 없음)

## 5. 수용 기준

- [ ] 집중 모드에서 "미완료로 종료"를 누르면 실제로 계산된 남은 시간이 `/focus/incomplete`에 보인다 (하드코딩 문구 아님)
- [ ] "확인하고 재배치"를 누르면 `schedule_blocks`에 새 study 블록이 실제로 생긴다
- [ ] 오늘 일정 중 실제로 겹치는 두 블록이 있을 때만 캘린더에 충돌 배너가 뜬다 (겹치는 게 없으면 안 뜸)
- [ ] 충돌 배너에서 재배치를 누르면 실제 블록 정보로 `/home/calendar/rebalance`가 뜬다
- [ ] 재배치 화면에서 "이대로 확정"을 누르면 캘린더에 새 시간이 반영된 걸 확인할 수 있다
- [ ] `loadStreakInfo`/`loadScheduleBlocks`/`loadScheduleBlockById`에 `user_id` 조건이 명시적으로 걸려 있다
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/lib/scheduling/placeStudyBlocks.ts` — 재사용할 배치 알고리즘
- `src/lib/supabase/quickTasks.ts`의 `previewQuickTaskPlacement`/`confirmQuickTask` — 거의 같은 "미리보기 → 확정" 패턴이라 그대로 참고해서 베끼면 빨라요
- `src/lib/supabase/scheduleBlocks.ts` — `loadScheduleBlockById`, `markScheduleBlockIncomplete`
- `src/app/(main)/focus/page.tsx` — `blockId`를 넘기는 기존 패턴 (완료 쪽은 이미 하고 있어요)

## 7. 진행 방식

겹치는 시간을 찾는 로직은 "오늘 하루" 범위에서만 돌리면 충분해요 (캘린더 일 뷰가 오늘 것만 보여주니까). 나중에 주/월 뷰까지 확장하고 싶으면 범위만 넓히면 돼요.
