# 작업 명세서 #10 — 선호 학습시간대 · 피로도 체크인 → 배치 반영

> 발표 피드백: "일정 + 사람들의 피로도/선호도 설문조사 → 결과를 일정 생성에 반영해야 한다." 지금 AI 배치(`placeStudyBlocks`)는 08:00~23:00 사이 빈 시간이면 어디든 채우고, 하루 배치량 상한(`dailyMaxMinutes`)도 항상 고정값이에요. 이번 라운드는 사용자가 "나는 보통 저녁에 공부한다" 같은 선호 시간대를 등록하고, 그날그날 "오늘 얼마나 지쳤는지"를 체크인하면, 배치 로직이 그 두 가지를 실제로 반영하도록 연결하는 거예요.

## 1. 범위

**포함:**
1. 온보딩/학기 설정 단계에서 "선호 학습 시간대"(아침/오후/저녁 등)와 "하루 최대 학습 시간" 등록
2. 홈 화면에 하루 1회 "오늘 컨디션 어때요?" 피로도 체크인 카드 (1~5점)
3. 배치 로직(`placeStudyBlocks`)이 선호 시간대를 우선 탐색하도록 확장 (부족하면 기존 범위로 자동 확장 — 못 채우는 것보단 나음)
4. 최근 평균 피로도가 높으면 그날의 배치량 상한을 자동으로 낮춤
5. 배치 이유(`placement_reasons`)에 "선호시간" 태그 추가

**포함 안 함:**
- 피로도를 웨어러블 기기 등 외부 데이터와 연동하는 것 — 지금은 사용자가 직접 체크인한 값만 사용
- 선호 시간대를 요일별로 세밀하게(월요일만 아침 등) 다르게 등록하는 UI는 1차로는 "요일 무관 공통 설정" + "특정 요일" 선택 정도만 (완전 커스텀 요일별 그리드는 다음 라운드)

## 2. 데이터 모델 변경

`supabase/migrations/0006_preferences_fatigue.sql` (신규)

```sql
alter table public.profiles
  add column preferred_study_windows jsonb, -- [{ weekday: 0-6|null(매일), startTime: "HH:mm", endTime: "HH:mm" }]
  add column preferred_daily_max_minutes integer;

create table public.fatigue_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  checkin_date date not null,
  fatigue_score smallint not null check (fatigue_score between 1 and 5),
  note text,
  created_at timestamptz not null default now(),
  unique (user_id, checkin_date)
);

alter table public.fatigue_checkins enable row level security;

create policy "fatigue_checkins are visible to their owner"
  on public.fatigue_checkins for select
  using (auth.uid() = user_id);

create policy "fatigue_checkins are insertable by their owner"
  on public.fatigue_checkins for insert
  with check (auth.uid() = user_id);
```

`unique (user_id, checkin_date)`가 있어서, 하루에 여러 번 체크인해도 마지막 값으로 upsert하면 돼요 (친구 기능의 `streak_activity` upsert 패턴과 동일).

## 3. 배치 로직 변경 — `src/lib/scheduling/placeStudyBlocks.ts`

`PlacementInput`에 필드 2개 추가 (기존 필드는 그대로 유지, 순수 함수라 테스트하기 쉬워요):

```ts
export type PlacementInput = {
  // ...기존 필드 그대로
  preferredWindows?: { weekday: number | null; startTime: string; endTime: string }[]; // weekday null = 매일
  recentAvgFatigue?: number; // 최근 3일 평균 (1~5). 없으면 미반영
};
```

동작:
1. `preferredWindows`가 있으면, 슬롯 탐색 시 그 시간대들을 **먼저** 훑고, 거기서 못 채운 세션만 기존 08:00~23:00 전체 범위로 확장해서 다시 탐색 (기존 `for (slotStartMin = STUDY_WINDOW_START_MINUTES; ...)` 루프를 감싸는 바깥 루프 하나 추가하는 정도)
2. `recentAvgFatigue >= 4`인 날은 그날의 유효 `dailyMaxMinutes`를 20% 낮춰서 계산 (예: 180분 → 144분). 다른 날은 그대로
3. 선호 시간대 안에 배치됐으면 `reasons`에 새 태그 추가: `{ tag: "선호시간", description: "평소 선호하시는 저녁 시간대에 배치했어요" }` (기존 태그 "마감"/"중요도"/"빈시간"과 같은 자리에 추가되는 네 번째 태그)

## 4. 화면/로직

### 선호 시간대 등록
- `src/app/(main)/semester/setup/page.tsx`에 섹션 추가 — 학기 기간 입력 아래, 과목 목록 위나 아래에 "선호 학습 시간대" 블록 (아침 06~12/오후 12~18/저녁 18~24 토글 버튼 + 하루 최대 학습시간 슬라이더 또는 숫자 입력)
- `handleSubmit`에서 `saveCourses`/`saveSemester` 호출과 같이 `profiles.preferred_study_windows`/`preferred_daily_max_minutes` 저장 (새 함수 `updatePreferences` in `src/lib/supabase/profile.ts`)
- 강의계획서 업로드 경로(syllabus upload)로 학기를 등록하는 사용자도 이 설정을 놓치지 않게, `/settings` 화면에도 같은 입력을 노출 (나중에 언제든 수정 가능하도록)

### 피로도 체크인
- 신규 컴포넌트 `src/components/features/home/FatigueCheckinCard.tsx` — `QuickCheckInCard`와 비슷한 톤의 카드, 이모지 1~5점 선택
- `src/app/(main)/home/page.tsx`에서 `QuickCheckInCard`와 `TodaySchedule` 사이에 배치. 오늘 이미 체크인했으면(= `fatigue_checkins`에 오늘 날짜 행이 있으면) 카드를 숨김
- 신규 `src/lib/supabase/checkins.ts` — `loadTodayCheckin`, `saveTodayCheckin`(upsert), `loadRecentAvgFatigue(days=3)` 함수
- 체크인 저장은 클라이언트에서 바로 Supabase 호출 (기존 quickTasks/rebalance와 같은 패턴, 별도 API 라우트 불필요)

### 배치 API 연결
- `src/app/api/schedule/generate/route.ts`에서 `placeStudyBlocks` 호출 전에 `profiles.preferred_study_windows`/`preferred_daily_max_minutes`와 `loadRecentAvgFatigue`를 조회해서 `preferredWindows`/`recentAvgFatigue`로 전달
- `preferred_daily_max_minutes`가 등록돼 있으면 기존 `DAILY_MAX_MINUTES` 고정값(180) 대신 그 값을 사용

## 5. 수용 기준

- [ ] `/semester/setup`(또는 `/settings`)에서 선호 시간대·하루 최대 학습시간을 등록하면 `profiles`에 저장된다
- [ ] 홈 화면에서 하루 1회 피로도 체크인 가능, 이미 했으면 카드가 안 보인다
- [ ] 선호 시간대를 등록한 사용자의 새 배치 결과가 그 시간대 안에 우선 들어간다 (선호 시간대가 부족해도 에러 없이 전체 범위로 확장 배치된다)
- [ ] 최근 3일 평균 피로도가 4 이상이면, 그날 배치량이 실제로 줄어든다 (테스트로 확인 가능)
- [ ] 선호 시간대에 배치된 블록의 `placement_reasons`에 "선호시간" 태그가 포함된다
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/lib/scheduling/placeStudyBlocks.ts` — 슬롯 탐색 루프(`STUDY_WINDOW_START_MINUTES`~`STUDY_WINDOW_END_MINUTES`, `SLOT_STEP_MINUTES`), `dailyMaxMinutes` 체크 부분
- `src/lib/supabase/streak.ts`의 `streak_activity` upsert 패턴 — `fatigue_checkins` 하루 1건 저장에 그대로 참고
- `src/lib/supabase/profile.ts` — `loadProfile`/`updateDisplayName` 패턴 그대로 `updatePreferences`에 재사용
- `src/app/(main)/home/page.tsx` — `QuickCheckInCard` 배치 자리, `loadProfile` 이미 호출 중이라 `preferred_*` 필드도 같이 받아오기 쉬움
- `src/app/api/schedule/generate/route.ts` — `placeStudyBlocks` 호출부

## 7. 진행 방식

배치 로직(`placeStudyBlocks.ts`)은 순수 함수라 DB 없이 유닛 테스트하기 좋아요. `preferredWindows`/`recentAvgFatigue`를 반영하는 로직부터 만들고 나서, UI(체크인 카드·설정 화면)를 붙이는 순서를 추천해요 — 로직이 먼저 검증되면 UI 작업이 훨씬 수월해요.
