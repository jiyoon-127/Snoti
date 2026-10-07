-- KLMS 등 일부 캘린더는 이벤트마다 과목 코드(CATEGORIES, 예: "EE.20001_2026_3")를 붙여서 준다.
-- 사용자 과목 이름이랑 자동으로 100% 맞힐 순 없지만(코드 vs 사람이 지은 이름), 사용자가 한 번
-- "이 코드 = 이 과목"이라고 알려주면 그 코드가 붙은 다음 일정들은 자동으로 분류할 수 있다.
alter table public.schedule_blocks add column external_category text;

create table public.calendar_import_course_mappings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  external_category text not null,
  course_id uuid not null references public.courses (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, external_category)
);

alter table public.calendar_import_course_mappings enable row level security;

create policy "calendar_import_course_mappings are visible to their owner"
  on public.calendar_import_course_mappings for select
  using (auth.uid() = user_id);

create policy "calendar_import_course_mappings are insertable by their owner"
  on public.calendar_import_course_mappings for insert
  with check (auth.uid() = user_id);

create policy "calendar_import_course_mappings are editable by their owner"
  on public.calendar_import_course_mappings for update
  using (auth.uid() = user_id);

create policy "calendar_import_course_mappings are deletable by their owner"
  on public.calendar_import_course_mappings for delete
  using (auth.uid() = user_id);
