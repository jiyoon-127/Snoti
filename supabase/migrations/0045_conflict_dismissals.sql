-- 캘린더 "일정이 겹쳐요"에서 "취소"(옮기지 않고 그대로 둠)를 누른 기록. 같은 겹침을 화면에 들어올
-- 때마다, 또 다른 기기에서 다시 묻지 않게 계정 단위로 남긴다. 두 일정의 시작 시각까지 같이 남겨서
-- 둘 중 하나라도 시간이 바뀌면 새 겹침으로 보고 다시 묻는다(conflictDismissals.ts). 두 일정 중
-- 하나가 지워지면 기록도 같이 지워진다.
create table public.conflict_dismissals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  study_block_id uuid not null references public.schedule_blocks (id) on delete cascade,
  other_block_id uuid not null references public.schedule_blocks (id) on delete cascade,
  study_starts_at timestamptz not null,
  other_starts_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (user_id, study_block_id, other_block_id, study_starts_at, other_starts_at)
);

create index conflict_dismissals_user_study_idx
  on public.conflict_dismissals (user_id, study_block_id);

alter table public.conflict_dismissals enable row level security;

create policy "conflict_dismissals are visible to their owner"
  on public.conflict_dismissals for select
  using (auth.uid() = user_id);

create policy "conflict_dismissals are insertable by their owner"
  on public.conflict_dismissals for insert
  with check (auth.uid() = user_id);
