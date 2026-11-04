-- 파일럿 측정 보완 (검증 계획 6절) — Snoti 주 시작 전에 적용한다.

-- 1) 완료를 어떻게 기록했는지: 집중 모드(focus) / 앱 없이 "완료" 버튼(manual) / 즉석 집중 기록(adhoc).
--    adhoc은 미리 계획한 공부가 아니라서 학습 이행률의 분모(예정 학습분)에서 뺀다.
alter table public.schedule_blocks
  add column if not exists completion_method text
    check (completion_method in ('focus', 'manual', 'adhoc'));

-- 2) 처음 만들어질 때 AI가 배치했는지. is_ai_placed는 사용자가 옮기면 false로 바뀌어서,
--    "AI 추천 수용률"의 분모(처음 AI가 배치한 블록)를 세려면 바뀌지 않는 값이 따로 필요하다.
alter table public.schedule_blocks
  add column if not exists originally_ai_placed boolean not null default false;

update public.schedule_blocks set originally_ai_placed = is_ai_placed where is_ai_placed;

create or replace function public.set_originally_ai_placed()
returns trigger
language plpgsql
as $$
begin
  new.originally_ai_placed := new.is_ai_placed;
  return new;
end;
$$;

drop trigger if exists schedule_blocks_set_originally_ai_placed on public.schedule_blocks;
create trigger schedule_blocks_set_originally_ai_placed
  before insert on public.schedule_blocks
  for each row execute function public.set_originally_ai_placed();

-- 3) 사용자 선택 기록 — AI 배치 블록을 직접 옮기기/나누기/지우기, 재조정 제안에서 무엇을 골랐는지.
--    블록이 지워져도 기록은 남아야 해서 block_id에 외래 키를 걸지 않는다.
--    개인정보: 과제 제목 같은 입력 내용은 넣지 않고 종류·개수·시각만 남긴다. 파일럿이 끝나면 지운다.
create table if not exists public.pilot_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 'ai_block_moved' | 'ai_block_split' | 'ai_block_deleted' | 'rebalance_choice'
  kind text not null check (char_length(kind) <= 40),
  block_id uuid,
  -- 예: {"trigger": "missed", "choice": "rebalanced", "count": 2}
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists pilot_events_user_created_idx on public.pilot_events (user_id, created_at desc);

alter table public.pilot_events enable row level security;

-- 참가자는 자기 기록을 "쓰기"만 한다. 팀은 관리자 화면(서비스 롤 키)으로만 읽는다.
drop policy if exists "pilot_events are insertable by their owner" on public.pilot_events;
create policy "pilot_events are insertable by their owner"
  on public.pilot_events for insert
  with check (auth.uid() = user_id);
