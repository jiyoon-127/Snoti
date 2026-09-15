-- 인앱 피드백 (파일럿 운영 중 사용자 의견 수집용). 조회는 굳이 클라이언트에 열어줄 필요 없이
-- Supabase 대시보드에서 직접 확인하면 되므로, insert 정책만 만든다.
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  message text not null,
  page_path text, -- 어느 화면에서 보냈는지 (선택, 문제 재현에 도움)
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;

create policy "feedback is insertable by its owner"
  on public.feedback for insert
  with check (auth.uid() = user_id);
