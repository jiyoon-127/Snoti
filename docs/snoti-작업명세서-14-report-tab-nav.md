# 작업 명세서 #14 — 리포트 탭 신설 + 하단 네비게이션 개편 (플로팅 + 버튼)

> 지금 "한 학기 리포트"(`/semester/report`)는 학기 중엔 들어갈 진입점이 마땅치 않고, 사실상 학기말에만 보게 되는 화면이에요. 오늘/이번 주 단위로 상시 확인할 수 있는 "리포트" 탭을 새로 만들고, 기존 스트릭·학기 리포트 화면도 그 안에서 이어서 볼 수 있게 연결해요. 자리를 만들기 위해 지금 하단 4번째 탭인 "추가"는 화면 오른쪽 아래 플로팅 버튼으로 옮기고(이미 홈 화면에만 있던 버튼을 전체 화면 공통으로 확장), 그 자리에 "리포트" 탭을 넣어요 — 탭 개수는 4개 그대로 유지돼요.
>
> UI 시안: [Snoti 리포트 탭 시안](https://claude.ai/code/artifact/3bbefd9a-7e33-4750-9ab0-58b2b0907664) — 리포트 메인, 집중 히스토리, 학기 리포트 3개 화면. 색상·카드·아이콘은 실제 코드(`StatTile`, `StreakCard`, `SubjectHoursBar`, `icons/index.tsx`)에서 그대로 가져와서 그렸어요.

## 1. 범위

**포함:**
1. 하단 네비게이션: "추가" 탭 제거, "리포트" 탭 신설 (친구/홈/학기/리포트, 4개 유지)
2. 플로팅 "+" 버튼을 홈 화면 전용에서 `(main)` 그룹 공통으로 확장 (친구/홈/학기/리포트 어디서든 오른쪽 아래에 뜸, 누르면 `/ai`로 이동은 동일)
3. `/report` 페이지 신규 — 스트릭, 오늘 집중시간, 이번주 집중시간 + "집중 히스토리"/"학기 리포트" 진입 카드 2개
4. `/report/history` 페이지 신규 — 날짜별 집중시간 히트맵 + 선택한 날짜의 완료 기록 상세
5. 기존 `/semester/report`("한 학기 리포트")를 리포트 탭에서 이어서 진입 가능하게 연결하고, 헤더 문구를 학기 중에 봐도 자연스럽도록 소폭 수정 ("OO년 O학기 마감" → "OO년 O학기 · N일째")

**포함 안 함:**
- `/semester/report`, `/semester/report/pattern`, `/semester/streak-record`의 기존 계산 로직 자체는 변경하지 않음 (이미 구현되어 있고 정상 동작 — 이번 작업은 진입 경로 재배치와 새 화면 추가에 집중)
- `/report/history`에서 학기 범위를 벗어난 과거 데이터의 페이지네이션/무한스크롤은 범위 밖 (한 학기 범위면 충분)

## 2. 데이터 모델 변경

없음 — 기존 `schedule_blocks`(`actual_minutes`, `status`, `starts_at`)만으로 전부 계산 가능. 신규 테이블 불필요.

## 3. 로직 — `src/lib/supabase/report.ts`에 함수 추가

이미 이 파일에 `loadSemesterReport`, `loadFocusPattern`, 그리고 파일 내부 전용 `loadStudyBlocksInRange` 헬퍼가 있어요. 아래 두 함수를 추가해요 (내부 헬퍼는 그대로 재사용):

```ts
export type ReportSummary = {
  currentStreakDays: number;
  todayMinutes: number;
  thisWeekMinutes: number;
};

export async function loadReportSummary(supabase: TypedClient): Promise<ReportSummary>
```
- 오늘: `schedule_blocks`에서 `tone='study'`, `starts_at`이 오늘(KST) 하루 범위인 것의 `actual_minutes` 합
- 이번 주: 이번 주 월요일(KST) 00:00 ~ 지금까지 범위로 동일하게 합산 (요일 계산은 `src/lib/scheduling/format.ts`의 KST 헬퍼 참고)
- `currentStreakDays`는 새로 계산하지 말고 기존 `src/lib/supabase/streak.ts`의 `loadStreakInfo` 결과를 그대로 씀 (화면에서 두 함수를 병렬로 불러도 되고, 이 함수 안에서 합쳐서 반환해도 됨 — 편한 쪽으로)

```ts
export type DailyFocusBucket = { date: string; minutes: number }; // date: YYYY-MM-DD (KST)
export type FocusHistory = { days: DailyFocusBucket[] };

export async function loadFocusHistory(
  supabase: TypedClient,
  semester: { startDate: string; endDate: string }
): Promise<FocusHistory>
```
- `loadFocusPattern`과 거의 같은 모양인데, 시간대(hour)가 아니라 날짜(date) 단위로 묶는 버전이에요 — `loadStudyBlocksInRange`로 학기 범위 블록을 가져온 다음, `status='completed'`인 것만 날짜별로 `actual_minutes` 합산

## 4. 화면/로직

### 4-1. 하단 네비게이션 — `src/components/layout/BottomNav.tsx`
`TABS` 배열에서 `ai`(추가) 항목을 지우고 `report` 항목을 추가:
```ts
{
  key: "report",
  label: "리포트",
  href: "/report",
  icon: BarChartIcon, // icons/index.tsx에 이미 있음, 새로 안 그려도 됨
  isActive: (p) =>
    p.startsWith("/report") ||
    p.startsWith("/semester/report") ||
    p.startsWith("/semester/streak-record"),
},
```
`SparkleIcon` import는 이 파일에서 더 안 쓰면 제거.

### 4-2. 플로팅 + 버튼 공통화
- 지금은 `src/app/(main)/home/page.tsx`에만 `<FloatingActionButton onClick={() => router.push("/ai")}>`이 있어요
- 이걸 `src/app/(main)/layout.tsx`(main 그룹 공통 레이아웃, `BottomNav`가 렌더링되는 바로 그 파일)로 옮겨서 친구/홈/학기/리포트 어디서든 공통으로 뜨게 해요
- `home/page.tsx`에 있던 개별 `FloatingActionButton` 호출은 제거 (레이아웃에서 한 번만 렌더링)
- 예외: `/focus`(집중모드 몰입 화면들)와 `/ai`, `/exam` 화면에서는 안 보이게 — `BottomNav`의 `isActive` 패턴처럼 `pathname.startsWith(...)`로 조건 분기

### 4-3. `/report` 메인 화면 — 신규 `src/app/(main)/report/page.tsx`
- 헤더: eyebrow(학기 라벨) + "리포트" 타이틀 — eyebrow는 `semester/report/page.tsx`의 `semesterLabel` 로직을 참고해서 만들되, "OO년 O학기 · N일째" 형태로
- `StreakCard`(기존 컴포넌트, `home/page.tsx`와 동일하게 재사용) — 여기서는 우측 "스트릭" 버튼은 빼거나, 누르면 `/report/history`로 연결
- 2열 그리드에 `StatTile`(기존 컴포넌트 그대로 재사용) × 2 — "오늘 집중시간" / "이번주 집중시간", `loadReportSummary` 결과를 `formatMinutesEnglish`로 "2h 15m" 형태로 표시 (기존 리포트 화면과 같은 포맷)
- 진입 카드 2개(신규 컴포넌트, `TodaySchedule`의 리스트 로우 느낌 참고): "집중 히스토리" → `/report/history`, "학기 리포트" → `/semester/report`

### 4-4. `/report/history` 화면 — 신규 `src/app/(main)/report/history/page.tsx`
- 헤더: 뒤로가기 + "집중 히스토리" + 학기 라벨 (`semester/streak-record/page.tsx` 헤더 패턴 그대로)
- 히트맵: `StreakHeatmap`은 3단계(peak/active/rest)라서 그대로 쓰기보다, 같은 패턴으로 4단계(많이/보통/조금/쉼)짜리 신규 `FocusHeatmap` 컴포넌트를 `src/components/features/report/`에 추가 — `loadFocusHistory` 결과를 일별 분량 기준으로 나눠서 렌더링 (기준 예: 0분=쉼, ~60분=조금, ~150분=보통, 150분 이상=많이 — 실제 데이터 분포 보고 조정 가능)
- 날짜 셀을 누르면 그 날짜에 완료된 `schedule_blocks`를 조회해서 하단에 리스트로 표시 (시간 + 제목 + 실제 소요시간) — `TodaySchedule`의 리스트 로우 스타일 재사용

### 4-5. 학기 리포트 헤더 문구만 수정
- `src/app/(main)/semester/report/page.tsx`의 `semesterLabel` 함수: `"OO년 O학기 마감"` → `"OO년 O학기 · N일째"`로 변경 (학기 시작일부터 오늘까지 경과 일수 계산 — `daysBetweenIso` 같은 기존 날짜 헬퍼 재사용 가능)
- 이 화면의 나머지 로직·레이아웃은 변경 없음, 리포트 탭에서 진입하는 경로만 늘어나는 것

## 5. 수용 기준

- [ ] 하단 네비게이션이 친구/홈/학기/리포트 4개로 보이고, 각 탭 이동이 정상 동작한다
- [ ] "+" 버튼이 홈/학기/친구/리포트 화면에서 공통으로 오른쪽 아래에 뜨고, 누르면 `/ai`로 이동한다
- [ ] `/focus/*`, `/ai`, `/exam` 화면에서는 "+" 버튼이 보이지 않는다
- [ ] `/report`에서 스트릭, 오늘 집중시간, 이번주 집중시간이 실데이터로 표시된다
- [ ] "집중 히스토리"/"학기 리포트" 카드를 누르면 각각의 화면으로 정상 이동한다
- [ ] `/report/history`에서 날짜별 히트맵이 실제 학습 분량 기준 색 단계로 표시되고, 날짜를 누르면 그날 완료 기록이 리스트로 뜬다
- [ ] `/semester/report` 헤더가 학기 중에 봐도 자연스러운 문구("N일째")로 보인다
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/components/layout/BottomNav.tsx` — 탭 구성 변경할 곳
- `src/components/ui/FloatingActionButton.tsx`, `src/app/(main)/home/page.tsx` — 기존 FAB 사용 패턴 (레이아웃으로 옮길 원본, 홈 페이지 쪽은 옮긴 뒤 호출 제거)
- `src/app/(main)/layout.tsx` — FAB 공통화할 위치
- `src/lib/supabase/report.ts` — `loadSemesterReport`, `loadFocusPattern`, 내부 `loadStudyBlocksInRange` — 그대로 재사용/확장
- `src/lib/supabase/streak.ts`의 `loadStreakInfo` — 스트릭 값 재사용
- `src/app/(main)/semester/report/page.tsx`, `src/app/(main)/semester/report/pattern/page.tsx` — 학기 리포트 화면 (로직 변경 없음, 헤더 문구만 수정)
- `src/components/features/schedule/StatTile.tsx`, `src/components/features/home/StreakCard.tsx`, `src/components/features/home/TodaySchedule.tsx` — 재사용할 기존 컴포넌트
- `src/components/features/streak/StreakHeatmap.tsx`, `src/app/(main)/semester/streak-record/page.tsx` — 히트맵 참고 패턴 (3단계 → 4단계로 확장한 신규 컴포넌트를 만들 때 구조 그대로 참고)
- `src/components/ui/icons/index.tsx`의 `BarChartIcon` — 리포트 탭 아이콘으로 이미 존재, 새로 그릴 필요 없음

## 7. 진행 방식

위 UI 시안 링크를 같이 보여주면 카드 배치·히트맵 색 단계·레이아웃 참고하기 좋아요. 진행 순서 추천:
1. BottomNav + FAB 레이아웃 이동 — 위험 적고 바로 눈에 보이는 변화라 먼저
2. `/report` 메인 화면 — 오늘/이번주 집중시간 계산은 기존 쿼리 패턴 재사용이라 빠르게 끝남
3. `/report/history` — 신규 집계 로직(날짜별 합산)이 필요해서 제일 오래 걸릴 구간
4. `/semester/report` 헤더 문구 수정 — 마지막에 가볍게
