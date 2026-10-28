-- 알림 피로도 조정 (기획안 12-c) + 집중 시작 알림 (기획안 9-f "일정 시작 알림·집중 모드 진입 알림").
--
-- 1) 알림 종류별 끄고 켜기 — 예전엔 "알림 받기" 스위치 하나라 전부 받거나 전부 끄는 것만 됐다.
-- 2) 집중 시작 알림: 그날 첫 공부, 또는 2시간 넘게 쉰 뒤의 공부 직전에만 보낸다 (하루 최대 3개).
-- 3) 집중 시작 알림을 3번 연속 무시하면(알림을 안 누르고, 시작 후 30분 안에 그 공부의 집중 모드도
--    안 열면) 자동으로 끈다. 사용자가 설정에서 다시 켜기 전까지는 안 보낸다.

alter table public.profiles
  add column notify_focus_start boolean not null default true,
  add column notify_morning_summary boolean not null default true,
  add column notify_evening_reminder boolean not null default true,
  add column notify_friends boolean not null default true,
  -- "무시 3번" 판단은 이 시각 이후에 보낸 알림만 센다 — 다시 켜면 처음부터 다시 센다.
  add column focus_start_enabled_at timestamptz not null default now(),
  -- 무시 3번으로 자동으로 꺼진 시각 (설정 화면 안내 문구용). 사용자가 직접 끈 경우엔 null.
  add column focus_start_auto_off_at timestamptz;

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('friend_request', 'friend_accepted', 'daily_reminder', 'today_summary', 'focus_start'));

-- 집중 시작 알림 한 건 = 한 행. 보낸 뒤 사용자가 반응했는지를 기록해서 "무시 3번"을 판단하고,
-- 파일럿 분석(알림 받은 공부 vs 안 받은 공부의 실행률)에도 쓴다.
create table public.focus_start_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  block_id uuid not null references public.schedule_blocks (id) on delete cascade,
  -- 보낼 때의 시작 시각. 나중에 사용자가 그 공부를 다른 시간으로 옮기면 판단에서 뺀다(void).
  block_starts_at timestamptz not null,
  sent_at timestamptz not null default now(),
  -- 그 공부의 집중 모드를 연 시각 (알림을 눌러서든, 앱에서 직접이든).
  acted_at timestamptz,
  opened_from_alert boolean not null default false,
  outcome text not null default 'pending' check (outcome in ('pending', 'acted', 'ignored', 'void')),
  evaluated_at timestamptz,
  unique (block_id, block_starts_at)
);

create index focus_start_alerts_user_sent_idx on public.focus_start_alerts (user_id, sent_at desc);
create index focus_start_alerts_pending_idx on public.focus_start_alerts (block_starts_at) where outcome = 'pending';

-- 보내기·판단은 서버(service role)가 하고, 사용자는 집중 모드를 열 때 acted_at만 채운다.
alter table public.focus_start_alerts enable row level security;

create policy "select own focus start alerts"
  on public.focus_start_alerts for select
  using (auth.uid() = user_id);

create policy "update own focus start alerts"
  on public.focus_start_alerts for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
