-- 가져온 캘린더 일정을 사용자가 지우면, 다음 동기화 때 다시 가져오지 않도록 원본 고유번호(UID)를 기억한다.
-- 예전엔 지운 일정이 다음 자동 동기화 때 그대로 다시 생겼다. 그 캘린더 가져오기를 지우면 이 기록도 함께 지워진다.
create table public.calendar_import_skipped_events (
  calendar_import_id uuid not null references public.calendar_imports (id) on delete cascade,
  external_uid text not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (calendar_import_id, external_uid)
);

alter table public.calendar_import_skipped_events enable row level security;

create policy "calendar_import_skipped_events are visible to their owner"
  on public.calendar_import_skipped_events for select
  using (auth.uid() = user_id);

create policy "calendar_import_skipped_events are insertable by their owner"
  on public.calendar_import_skipped_events for insert
  with check (auth.uid() = user_id);

create policy "calendar_import_skipped_events are deletable by their owner"
  on public.calendar_import_skipped_events for delete
  using (auth.uid() = user_id);
