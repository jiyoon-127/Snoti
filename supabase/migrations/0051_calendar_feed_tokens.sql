-- 구글 캘린더 등에 "URL로 추가"하는 구독 주소의 비밀 토큰 — 사람마다 하나.
-- 구글 캘린더는 로그인 없이 이 주소를 주기적으로 가져가므로, 주소 안의 토큰이 곧 열쇠다.
-- 주소가 새어 나가면 설정에서 "주소 새로 만들기"로 토큰을 바꾸면 예전 주소는 바로 끊긴다(행을 덮어씀).
-- 토큰으로 사용자를 찾는 일은 /api/calendar/feed가 service role로 하고, 사용자는 자기 행만 보고 바꾼다.
create table public.calendar_feed_tokens (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  token text not null unique check (length(token) >= 32),
  created_at timestamptz not null default now()
);

alter table public.calendar_feed_tokens enable row level security;

create policy "calendar_feed_tokens are visible to their owner"
  on public.calendar_feed_tokens for select
  using (auth.uid() = user_id);

create policy "calendar_feed_tokens are insertable by their owner"
  on public.calendar_feed_tokens for insert
  with check (auth.uid() = user_id);

create policy "calendar_feed_tokens are updatable by their owner"
  on public.calendar_feed_tokens for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "calendar_feed_tokens are deletable by their owner"
  on public.calendar_feed_tokens for delete
  using (auth.uid() = user_id);
