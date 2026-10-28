-- 참가자 화면에서 난 오류를 자동으로 모아두는 표 — 참가자가 말해주지 않아도 팀이 /admin/errors에서
-- 문제를 빨리 찾기 위함 (src/lib/errorReporting.ts).
-- 개인정보: 사용자가 입력한 내용(말한 문장·과제 제목·사진·녹음), 이메일, 이름, IP는 넣지 않는다.
-- 오류 문장은 클라이언트에서 이메일처럼 보이는 부분을 지우고 300자로 자른 뒤 보낸다.
-- 회원가입 동의서(src/lib/consent.ts)에 수집 항목·보관 기간이 안내돼 있다 — 파일럿이 끝나면
-- `delete from public.client_errors;`로 지운다.
create table public.client_errors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 어디서 난 오류인지: 'voice' | 'photo' | 'home' | 'page' | 'window' | 'promise' 등
  source text not null check (char_length(source) <= 40),
  message text not null check (char_length(message) <= 300),
  -- 화면 경로만(예: /ai) — ?email=... 같은 뒷부분은 클라이언트에서 잘라서 보낸다
  page text not null check (char_length(page) <= 200),
  -- "iPhone Safari"처럼 기기·브라우저 종류만
  device text not null check (char_length(device) <= 60),
  created_at timestamptz not null default now()
);

create index client_errors_created_at_idx on public.client_errors (created_at desc);

alter table public.client_errors enable row level security;

-- 참가자는 자기 오류를 "쓰기"만 할 수 있다. 읽기 정책이 없어서 참가자는 아무것도 못 읽고,
-- 팀은 관리자 화면(서비스 롤 키)으로만 본다.
create policy "client_errors are insertable by their owner"
  on public.client_errors for insert
  with check (auth.uid() = user_id);
