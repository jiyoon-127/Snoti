# 작업 명세서 #3 — 배치 결과/캘린더/홈 화면을 실제 데이터로 전환

> 명세서 #1(수업시간표), #2(AI 배치 로직)가 끝나서 `schedule_blocks`에 진짜 수업 블록 + AI가 배치한 study 블록이 쌓이고 있다는 전제로 진행해요. 이번엔 그 데이터를 보여주는 화면들을 mock에서 실데이터로 바꿔요.

## 0. 지금 상태 (왜 이 작업이 좀 큼)

`src/components/features/schedule/mockScheduleBlocks.ts`는 "5/11(월)~5/15(금)"이라는 **고정된 한 주**, `day: 0~4`, `time: "10"|"11"|"14"|"15"|"17"` 같은 **고정된 시간 슬롯**으로 만들어진 목데이터예요. 아래 화면들이 전부 이 파일을 직접 import해서 씀:

- `WeekGrid.tsx`, `DayAgenda.tsx` (컴포넌트)
- `home/calendar/page.tsx` (주/일 뷰)
- `semester/schedule-preview/page.tsx`, `[blockId]/page.tsx`, `confirm/page.tsx`
- `TodaySchedule.tsx` (홈 대시보드, 이건 텍스트는 하드코딩이고 타입만 mock에서 가져옴)
- `MonthCalendar`는 `mockCalendar.ts`(월 뷰, 5월 고정)를 씀

그래서 이번 작업의 핵심은: **"고정된 목업 주간" 대신 "실제 오늘 날짜 기준 데이터"로 컴포넌트들이 동작하도록 바꾸는 것**이에요. UI 디자인 자체(그리드 모양, 카드 스타일)는 그대로 두고, 데이터 소스만 바꾸는 리팩터링에 가까워요.

## 1. 범위

**포함:**
1. `schedule_blocks`(+join한 `courses`, `assignments`)를 읽어서 위 mock 타입(`ScheduleBlock` 등)과 같은 모양으로 변환하는 어댑터 함수
2. `WeekGrid`, `DayAgenda`, `TodaySchedule`를 "데이터를 prop으로 받는" 컴포넌트로 바꾸기 (지금은 내부에서 mock을 직접 import함)
3. `home/calendar`, `home`(대시보드), `semester/schedule-preview` 3개 화면을 실데이터 로딩으로 교체
4. `MonthCalendar`도 실제 과목의 `midterm_date`/`final_date`/과제 마감일 기준으로 점(dot) 표시

**포함 안 함:**
- `ConflictBanner`(일정 충돌 감지)와 `rebalance`(재배치) 화면 — 실제 충돌 감지 로직은 다음 라운드
- 캘린더에서 직접 드래그해서 일정 수정하는 기능

## 2. 데이터 어댑터 — `src/lib/supabase/scheduleBlocks.ts`

명세서 #1, #2에서 이미 이 파일 이름이 언급됐죠 — 여기에 조회 함수를 추가해요.

```ts
export type UiScheduleBlock = {
  id: string;
  startsAt: string; // ISO
  endsAt: string;
  tone: "class" | "study" | "personal" | "routine";
  title: string;
  courseName?: string;
  isAiPlaced: boolean;
  status: "scheduled" | "completed" | "incomplete";
  reasons?: { tag: string; description: string }[]; // placement_reasons 그대로
};

export async function loadScheduleBlocks(
  supabase: TypedClient,
  range: { from: string; to: string } // ISO date
): Promise<UiScheduleBlock[]> { ... }
```

- `starts_at`이 `from`~`to` 사이인 블록을 `courses(name)` join해서 가져오기
- 기존 `courses.ts`의 `loadCourseSummaries`처럼 select에 관련 테이블 join 문법 그대로 참고

그리고 화면에 필요한 "요일 인덱스 / 시간 슬롯 / 라벨" 계산은 각 화면 쪽 헬퍼로 분리하는 걸 추천해요 (예: `src/lib/scheduling/format.ts`):

```ts
function toDateLabel(iso: string): string // "5/14 목"
function toTimeRangeLabel(startsAt: string, endsAt: string): string // "11:00 — 11:40"
function toDurationLabel(startsAt: string, endsAt: string): string // "40분" (lib/duration.ts 재사용)
function weekdayIndexMonFirst(iso: string): number // 월=0 ... 일=6
```

## 3. 컴포넌트 변경

### `WeekGrid.tsx`
지금: `WEEK_DAYS`, `TIME_SLOTS`, `getBlocksByDayAndTime`를 mock에서 직접 가져다 씀.
변경: `weekDays: { label: string; date: number; isToday: boolean }[]`와 `blocks: UiScheduleBlock[]`를 prop으로 받아서, 컴포넌트 안에서 오늘 기준 이번 주 월~금을 계산해 그리드를 그림. 시간 슬롯은 고정 배열 대신 "그 주에 실제로 존재하는 블록들의 시간대"로 동적 계산하거나, 우선은 기존처럼 대표 시간대 몇 개(예: 9~21시 매시간)로 넓혀도 괜찮아요 — 디자인이 깨지지만 않으면 단순한 쪽으로 결정해서 진행해주세요.

### `DayAgenda.tsx`
지금: 하드코딩된 `ITEMS` 배열.
변경: `items: UiScheduleBlock[]` prop을 받아서 오늘 하루 블록을 시간순으로 렌더링. `hasConflict`는 이번 작업 범위 밖이니 일단 빼거나 항상 `false`.

### `TodaySchedule.tsx`
지금: 하드코딩된 `TODAY_ITEMS`.
변경: `items: UiScheduleBlock[]` prop을 받아서 렌더링. study 블록만 `/focus`로 이동(`href`)하도록 유지하되, 이동할 때 **어떤 schedule_block인지 알 수 있게 쿼리 파라미터에 `blockId`를 반드시 포함**시켜주세요 (`/focus?blockId=...&title=...&minutes=...`) — 명세서 #4(집중 모드)에서 이 값을 그대로 사용해요.

### `MonthCalendar` / `mockCalendar.ts`
`courses`의 `midterm_date`, `final_date`, `assignments`의 `due_date`를 모아서 날짜별 dot 색상 데이터를 만드는 변환 함수를 추가 (`mockCalendar.ts`의 `MAY_WEEKS` 데이터 구조를 실데이터 버전으로 생성하는 함수로 대체).

## 4. 화면별 적용

- `src/app/(main)/home/page.tsx`: `useEffect`로 오늘 하루 범위 `loadScheduleBlocks` 호출 → `TodaySchedule`에 전달 (기존 `semester/page.tsx`의 로딩/에러 처리 패턴 그대로 따라가기)
- `src/app/(main)/home/calendar/page.tsx`: 일/주/월 뷰 전환 시 각각 해당 범위로 데이터 로딩. `resolved=1` 쿼리로 충돌 배너 숨기는 기존 로직은 유지(다음 라운드에서 실제 충돌 감지로 교체 예정이라는 주석만 남겨두기)
- `src/app/(main)/semester/schedule-preview/page.tsx`: `/api/schedule/generate`(명세서 #2) 응답 또는 방금 생성된 study 블록들을 불러와서 `WeekGrid`에 표시
- `src/app/(main)/semester/schedule-preview/[blockId]/page.tsx`: `getBlockById(mock)` 대신 실제 `schedule_blocks` 한 건을 `id`로 조회해서 `placement_reasons` 표시
- `src/app/(main)/semester/schedule-preview/confirm/page.tsx`: `getStudyBlocksSorted()` 대신 실제 study 블록 목록을 마감일/날짜순 정렬해서 표시. "이대로 확정" 버튼은 각 블록의 `status`는 그대로 두되(이미 `scheduled`), 사용자가 이 화면까지 왔다는 것 자체가 확정 의미이므로 별도 상태 변경 없이 홈으로 이동해도 됨 — 필요하면 `is_ai_placed`는 이미 true이므로 추가 플래그 없이 넘어가도 무방

## 5. 수용 기준

- [ ] 홈 화면 오늘 일정에 실제 수업 + AI가 배치한 study 블록이 시간순으로 보임 (mock 텍스트 안 보임)
- [ ] 캘린더 일/주 뷰가 오늘 기준 실제 주간 데이터를 보여줌 (더 이상 "5/11~5/15"에 고정 안 됨)
- [ ] 월 뷰에 실제 시험/과제 마감일 dot이 표시됨
- [ ] `/semester/schedule-preview`에서 블록 클릭 시 실제 `placement_reasons`가 이유 화면에 나옴
- [ ] 홈 화면의 study 블록을 눌러서 `/focus`로 이동하면 URL에 실제 `blockId`가 포함됨
- [ ] `npm run lint`, `npm run build` 통과, 기존 화면들 레이아웃 안 깨짐

## 6. 참고할 기존 코드

- `src/app/(main)/semester/page.tsx` — Supabase 데이터를 `useEffect`로 불러와서 로딩/에러 상태 처리하는 패턴
- `src/lib/supabase/courses.ts` — join select 문법
- `src/lib/duration.ts` — 시간 포맷 관련 함수 재사용

## 7. 진행 방식

- 컴포넌트 시그니처를 prop 받는 방식으로 바꾸는 작업이라 여러 파일을 동시에 손대게 돼요. 한 화면씩 순서대로(홈 → 캘린더 → 배치결과) 진행하면서, 화면마다 실제로 브라우저에서 확인해보고 다음으로 넘어가주세요.
- 각 파일 수정 전에 "이 컴포넌트가 지금 mock에서 뭘 가져다 쓰고 있고, 그걸 어떤 prop으로 바꿀 건지" 한 문장으로 먼저 설명해주세요.
