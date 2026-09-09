-- 알림 인프라 (인앱 알림함 + 웹 푸시 구독) + 캘린더 가져오기(import) 데이터 모델.

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade, -- 받는 사람
  actor_user_id uuid references auth.users (id) on delete set null, -- 발생시킨 사람 (없을 수도 있음, 예: 시스템 리마인더)
  type text not null check (type in ('friend_request', 'friend_accepted', 'cheer', 'daily_reminder')),
  payload jsonb,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index notifications_user_id_created_at_idx
  on public.notifications (user_id, created_at desc);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  created_at timestamptz not null default now()
);

create table public.calendar_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  label text not null, -- 사용자가 붙인 이름, 예: "학교 셔틀 캘린더"
  source_url text, -- URL 구독형일 때만
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.schedule_blocks
  add column calendar_import_id uuid references public.calendar_imports (id) on delete cascade,
  add column external_uid text; -- ICS UID, 재동기화 시 upsert 기준

create unique index schedule_blocks_external_uid_idx
  on public.schedule_blocks (user_id, external_uid) where external_uid is not null;

-- RLS: 본인 것만 select, is_read는 본인만 update. insert는 트리거(security definer)에서만
-- 발생하므로 클라이언트가 direct insert할 수 있는 정책은 만들지 않는다.
alter table public.notifications enable row level security;

create policy "select own notifications"
  on public.notifications for select
  using (auth.uid() = user_id);

create policy "update own notifications"
  on public.notifications for update
  using (auth.uid() = user_id);

alter table public.push_subscriptions enable row level security;

create policy "manage own push subscriptions"
  on public.push_subscriptions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.calendar_imports enable row level security;

create policy "manage own calendar imports"
  on public.calendar_imports for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 트리거: 친구 요청 도착 (요청 받는 사람에게 알림)
create or replace function public.notify_friend_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'pending' then
    insert into public.notifications (user_id, actor_user_id, type)
    values (new.friend_user_id, new.user_id, 'friend_request');
  end if;
  return new;
end;
$$;

create trigger on_friendship_insert
  after insert on public.friendships
  for each row execute function public.notify_friend_request();

-- 트리거: 친구 요청 수락됨 (요청 보낸 사람에게 알림)
create or replace function public.notify_friend_accepted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending' and new.status = 'accepted' then
    insert into public.notifications (user_id, actor_user_id, type)
    values (new.user_id, new.friend_user_id, 'friend_accepted');
  end if;
  return new;
end;
$$;

create trigger on_friendship_update
  after update on public.friendships
  for each row execute function public.notify_friend_accepted();

-- 트리거: 응원 받음
create or replace function public.notify_cheer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, actor_user_id, type)
  values (new.to_user_id, new.from_user_id, 'cheer');
  return new;
end;
$$;

create trigger on_cheer_insert
  after insert on public.cheers
  for each row execute function public.notify_cheer();
