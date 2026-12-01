-- 구글 캘린더로 바로 보내기 — 사용자가 구글 계정을 연결하면 Snoti가 구글에 'Snoti' 캘린더를 만들고,
-- 5분마다(focus-start 크론) Snoti 일정(가져온 일정 제외)을 그 캘린더에 맞춰 넣는다.
-- 구글 권한은 calendar.app.created 하나 — Snoti가 만든 캘린더만 건드리고 다른 일정은 보지 못한다.
--
-- 구글 토큰이 들어 있어서 앱 화면(로그인한 사용자)에서는 읽지도 쓰지도 못하게 한다 — RLS를 켜고 정책을 두지 않는다.
-- 서버(service role)만 읽고 쓰고, 설정 화면에는 /api/calendar/google이 필요한 상태만 알려준다.
create table public.google_calendar_exports (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- 구글 refresh token을 GOOGLE_CALENDAR_TOKEN_KEY로 암호화(AES-256-GCM)한 값
  refresh_token_sealed text not null,
  -- Snoti가 구글에 만든 'Snoti' 캘린더 ID
  calendar_id text not null,
  -- 구글에 보낸 일정 기록: { 일정UID: { id, hash, etag, end } } — 바뀐 것만 다시 보내기 위해
  synced_events jsonb not null default '{}'::jsonb,
  -- 사용자가 구글에서 직접 고치거나 지운 일정의 UID 목록 — Snoti가 더 이상 건드리지 않는다
  google_edited jsonb not null default '[]'::jsonb,
  -- 구글 연결이 끊김(권한 취소·만료) — 다시 연결할 때까지 보내지 않는다
  needs_reconnect boolean not null default false,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

alter table public.google_calendar_exports enable row level security;
