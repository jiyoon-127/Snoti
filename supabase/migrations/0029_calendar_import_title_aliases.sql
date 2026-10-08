-- 과목 코드가 없는 캘린더(Google 캘린더 등)는 일정 제목에 과목 이름 대신 줄임말을 쓰는 경우가
-- 많다(예: "신호및시스템"을 "신시"로). 줄임말은 과목 이름 부분 일치로는 못 잡아내니, 사용자가
-- 한 번 "이 줄임말 = 이 과목"이라고 알려주면 기억해뒀다가 다음부터 자동으로 알아보게 한다 —
-- calendar_import_course_mappings(과목 코드 버전)와 같은 원리.
create table public.calendar_import_title_aliases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  alias text not null,
  course_id uuid not null references public.courses (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, alias)
);

alter table public.calendar_import_title_aliases enable row level security;

create policy "calendar_import_title_aliases are visible to their owner"
  on public.calendar_import_title_aliases for select
  using (auth.uid() = user_id);

create policy "calendar_import_title_aliases are insertable by their owner"
  on public.calendar_import_title_aliases for insert
  with check (auth.uid() = user_id);

create policy "calendar_import_title_aliases are editable by their owner"
  on public.calendar_import_title_aliases for update
  using (auth.uid() = user_id);

create policy "calendar_import_title_aliases are deletable by their owner"
  on public.calendar_import_title_aliases for delete
  using (auth.uid() = user_id);
