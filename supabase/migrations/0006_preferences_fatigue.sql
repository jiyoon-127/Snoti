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
