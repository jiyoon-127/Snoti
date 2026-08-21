-- 1) 프로필에 "친구 코드" 추가 — 친구가 나를 찾을 때 쓰는 짧은 코드
alter table public.profiles
  add column friend_code text unique not null
  default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));

-- 2) 프로필은 이름/코드만 있는 가벼운 정보라, 로그인한 사용자라면 누구나 조회 가능하게 (친구 코드로 찾기 위해 필요)
create policy "profiles are visible to any signed-in user"
  on public.profiles for select
  to authenticated
  using (true);

-- 3) friendships — 수락/거절(업데이트), 취소/삭제 정책이 빠져 있었으므로 추가
create policy "friendships are updatable by the recipient"
  on public.friendships for update
  using (auth.uid() = friend_user_id)
  with check (auth.uid() = friend_user_id);

create policy "friendships are deletable by either side"
  on public.friendships for delete
  using (auth.uid() = user_id or auth.uid() = friend_user_id);

-- 4) 응원 기록
create table public.cheers (
  id uuid primary key default gen_random_uuid(),
  from_user_id uuid not null references auth.users (id) on delete cascade,
  to_user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index cheers_to_user_id_idx on public.cheers (to_user_id);

alter table public.cheers enable row level security;

create policy "cheers are visible to sender or receiver"
  on public.cheers for select
  using (auth.uid() = from_user_id or auth.uid() = to_user_id);

create policy "cheers are insertable by the sender, to an accepted friend"
  on public.cheers for insert
  with check (
    auth.uid() = from_user_id
    and exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and (
          (f.user_id = auth.uid() and f.friend_user_id = cheers.to_user_id)
          or (f.friend_user_id = auth.uid() and f.user_id = cheers.to_user_id)
        )
    )
  );

-- 5) 친구의 스트릭용 활동 날짜만 골라서 돌려주는 함수 (accepted 친구만, 최근 날짜만)
create or replace function public.get_friend_streak_activity(friend_ids uuid[], since_date date)
returns table (user_id uuid, activity_date date)
language sql
security definer
set search_path = ''
as $$
  select sa.user_id, sa.activity_date
  from public.streak_activity sa
  where sa.user_id = any(friend_ids)
    and sa.activity_date >= since_date
    and exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and (
          (f.user_id = auth.uid() and f.friend_user_id = sa.user_id)
          or (f.friend_user_id = auth.uid() and f.user_id = sa.user_id)
        )
    );
$$;

grant execute on function public.get_friend_streak_activity(uuid[], date) to authenticated;

-- 6) 친구가 "지금 집중 중"인지만 알려주는 함수 (제목/과목 등 민감한 정보는 아예 select 안 함)
create or replace function public.get_friend_focus_status(friend_ids uuid[])
returns table (user_id uuid, started_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  select sb.user_id, sb.starts_at as started_at
  from public.schedule_blocks sb
  where sb.user_id = any(friend_ids)
    and sb.tone = 'study'
    and sb.status = 'scheduled'
    and now() between sb.starts_at and sb.ends_at
    and exists (
      select 1 from public.friendships f
      where f.status = 'accepted'
        and (
          (f.user_id = auth.uid() and f.friend_user_id = sb.user_id)
          or (f.friend_user_id = auth.uid() and f.user_id = sb.user_id)
        )
    );
$$;

grant execute on function public.get_friend_focus_status(uuid[]) to authenticated;
