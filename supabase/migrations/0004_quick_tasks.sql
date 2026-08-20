-- 강의계획서(과목)와 무관한 빠른 입력(음성/사진/직접입력) 할 일을 저장하는 테이블.
-- assignments는 반드시 course_id가 필요해서, 동아리/약속/기타처럼 과목과 무관한 항목은 여기 저장한다.
create table public.quick_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id uuid references public.courses (id) on delete set null, -- 과목 무관이면 null
  category text not null check (category in ('course', 'club', 'appointment', 'other')),
  title text not null,
  due_at timestamptz,
  estimated_minutes integer,
  prefers_split boolean not null default false,
  source text not null check (source in ('voice', 'photo', 'manual')),
  raw_input text, -- 음성 transcript나 원본 텍스트 (디버깅/재분석용)
  created_at timestamptz not null default now()
);

create index quick_tasks_user_id_idx on public.quick_tasks (user_id);

alter table public.quick_tasks enable row level security;

create policy "quick_tasks are visible to their owner"
  on public.quick_tasks for select
  using (auth.uid() = user_id);

create policy "quick_tasks are insertable by their owner"
  on public.quick_tasks for insert
  with check (auth.uid() = user_id);
