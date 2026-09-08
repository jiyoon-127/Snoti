-- 완료 기록 기반 개인화 보정 계수를 저장하는 테이블.
-- 조회는 본인만(RLS select 정책), 쓰기는 아래 security definer 함수를 통해서만 허용한다
-- (클라이언트가 남의 통계를 조작하거나 자기 값을 함부로 부풀릴 수 없게, insert/update용 테이블 정책은 만들지 않음).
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

-- 완료 처리 시점(completeScheduleBlock)에서 재계산한 값을 "내 것만" 안전하게 upsert하는 함수.
-- auth.uid()를 파라미터로 안 받고 함수 안에서 직접 구해서 쓰므로, 남의 user_id로 쓰는 게 원천적으로 불가능하다.
create or replace function public.upsert_user_scheduling_stats(
  p_duration_correction_factor numeric,
  p_best_completion_weekday smallint,
  p_best_completion_hour smallint,
  p_sample_size integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_scheduling_stats (
    user_id, duration_correction_factor, best_completion_weekday, best_completion_hour, sample_size, updated_at
  )
  values (
    auth.uid(), p_duration_correction_factor, p_best_completion_weekday, p_best_completion_hour, p_sample_size, now()
  )
  on conflict (user_id) do update set
    duration_correction_factor = excluded.duration_correction_factor,
    best_completion_weekday = excluded.best_completion_weekday,
    best_completion_hour = excluded.best_completion_hour,
    sample_size = excluded.sample_size,
    updated_at = now();
end;
$$;

revoke all on function public.upsert_user_scheduling_stats(numeric, smallint, smallint, integer) from public;
grant execute on function public.upsert_user_scheduling_stats(numeric, smallint, smallint, integer) to authenticated;
