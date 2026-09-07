# 작업 명세서 #12 — 완료 기록 기반 개인화 보정 (실사용자 데이터로 배치 학습)

> 발표 피드백: "실제 사용자 경험 데이터를 사용해서 AI를 학습시켜야 한다." 지금 배치 로직은 완전 규칙 기반이라, 사용자가 앱을 오래 써도 배치가 더 좋아지지 않아요. 이번 라운드는 복잡한 머신러닝 대신, **완료 기록(실제 소요시간, 완료율 높은 시간대)을 바탕으로 보정 계수를 계산해서 다음 배치에 반영**하는 v1을 만들어요. "설계돼 있다"는 걸 보여주는 게 이번 라운드의 목적이라, 데이터가 아직 부족해도 안전하게 동작해야 해요.

> **우선순위 참고**: 이 항목은 P2(여유 있으면 진행)예요. 데이터가 실제로 쌓이려면 파일럿이 먼저 돌아야 의미가 생기기 때문에, 파일럿 운영과 병행하거나 파일럿 이후로 미뤄도 괜찮아요. 다만 명세는 먼저 완성해서, 클로드코드에게 언제든 넘길 수 있게 해둬요.

## 1. 범위

**포함:**
1. 사용자별 "실제소요시간/예상시간" 평균 보정 계수 계산·저장
2. 사용자별 "완료율이 가장 높은 요일/시간대" 계산·저장
3. 배치 API가 보정 계수를 반영해서 `estimatedMinutes`를 조정
4. 데이터가 부족한(완료 기록 5건 미만) 사용자는 보정 없이 기존 로직 그대로 동작

**포함 안 함:**
- 실제 머신러닝 모델 학습/서빙 (이번 라운드는 통계적 보정 계수 수준)
- "완료율 높은 시간대"를 배치 우선순위에 직접 반영하는 것 (이번엔 계산·저장까지만 — 배치 로직에 실제로 연결하는 건 계수 검증 후 다음 라운드)

## 2. 데이터 모델 변경

`supabase/migrations/0007_user_scheduling_stats.sql` (신규)

```sql
create table public.user_scheduling_stats (
  user_id uuid primary key references auth.users (id) on delete cascade,
  duration_correction_factor numeric not null default 1.0, -- 실제소요시간 / 예상시간의 평균
  best_completion_weekday smallint, -- 완료율이 가장 높은 요일 (0=일 ~ 6=토)
  best_completion_hour smallint, -- 완료율이 가장 높은 시간대 (0~23)
  sample_size integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.user_scheduling_stats enable row level security;

create policy "user_scheduling_stats are visible to their owner"
  on public.user_scheduling_stats for select
  using (auth.uid() = user_id);
```

update/insert는 `security definer` 함수나 서버(API route)에서만 하도록, insert/update용 클라이언트 정책은 만들지 않아요 (조회만 본인, 쓰기는 서버 로직에서만).

## 3. 통계 계산 — 신규 `src/lib/scheduling/computeUserStats.ts`

DB 접근 없는 순수 함수로 만들어서(`placeStudyBlocks.ts`와 같은 패턴), 입력으로 완료된 study 블록 목록을 받아 통계를 계산해요:

```ts
export type CompletedBlockSample = {
  estimatedMinutes: number;
  actualMinutes: number;
  startsAt: string; // 완료율 요일/시간대 계산용
};

export type UserSchedulingStats = {
  durationCorrectionFactor: number;
  bestCompletionWeekday: number | null;
  bestCompletionHour: number | null;
  sampleSize: number;
};

export function computeUserStats(samples: CompletedBlockSample[]): UserSchedulingStats
```

- `durationCorrectionFactor` = `actualMinutes / estimatedMinutes`의 평균 (샘플이 0개면 1.0 기본값)
- `bestCompletionWeekday`/`bestCompletionHour`는 `startsAt` 기준으로 요일별/시간대별 완료 건수를 집계해서 가장 많은 쪽 (샘플 부족하면 `null`)

## 4. 화면/로직

### 통계 갱신 시점
- 배치 작업이 아니라 **완료 처리 시점에 이벤트 기반으로 갱신** (별도 크론 불필요, 부담 적음)
- `src/lib/supabase/scheduleBlocks.ts`의 `completeScheduleBlock` 함수 끝에서, 해당 사용자의 최근 완료 study 블록들(`status='completed' and actual_minutes is not null`)을 다시 조회해서 `computeUserStats`로 재계산 → `user_scheduling_stats`에 upsert
- (참고: `completeScheduleBlock`은 지금 클라이언트에서 직접 호출되는 함수라 여기서 무거운 집계를 매번 돌리는 게 부담되면, 별도 API 라우트 `src/app/api/stats/recompute/route.ts`로 옮겨서 `focus/complete` 진입 후 비동기로 호출하는 방식도 가능 — 구현 편한 쪽으로 선택)

### 배치 API 반영
- `src/app/api/schedule/generate/route.ts`에서 `placeStudyBlocks` 호출 전에 `user_scheduling_stats` 조회
- `sample_size >= 5`이면 각 task의 `estimatedMinutes`에 `duration_correction_factor`를 곱해서 보정된 값을 사용 (예: 원래 90분 예상인데 계수가 1.3이면 117분으로 배치)
- `sample_size < 5`면 보정 없이 그대로

## 5. 수용 기준

- [ ] 완료 기록이 5건 이상 쌓인 사용자는 이후 배치에서 보정된 예상시간이 실제로 적용된다 (테스트로 확인 가능)
- [ ] 데이터가 부족한 신규 사용자는 에러 없이 기존 로직 그대로 동작한다
- [ ] `user_scheduling_stats`는 본인 것만 조회 가능하다 (RLS 확인)
- [ ] `npm run lint`, `npm run build` 통과

## 6. 참고할 기존 코드

- `src/lib/scheduling/placeStudyBlocks.ts` — `PlacementTask.estimatedMinutes`를 보정된 값으로 넘기면 되므로, 이 파일 자체는 안 건드려도 됨
- `src/lib/supabase/scheduleBlocks.ts`의 `completeScheduleBlock` — 통계 재계산을 트리거할 위치
- `src/app/api/schedule/generate/route.ts` — 보정값 반영할 위치
- `src/lib/supabase/rebalance.ts`, `src/lib/supabase/quickTasks.ts` — 같은 배치 로직을 쓰는 다른 진입점들. 이번 라운드에서 여기까지 보정 반영할지는 여유에 따라 선택 (필수 아님)

## 7. 진행 방식

이 명세는 파일럿으로 실제 데이터가 쌓이기 전까지는 "샘플 부족 → 미반영"만 계속 동작하게 돼요. 그러니 구현 후에는 가짜 완료 기록을 여러 건 만들어서(테스트 계정으로 완료 버튼 5번 이상 누르기) 보정이 실제로 걸리는지 눈으로 확인하는 과정이 꼭 필요해요.
