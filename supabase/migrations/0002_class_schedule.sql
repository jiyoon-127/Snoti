-- 학기 기간 + 과목별 수업 시간표
-- courses/assignments (0001_init.sql)를 확장해서, "빈 시간"을 계산할 수 있는 기초 데이터를 만든다.

-- 학기 기간 (사용자당 1개, 지금은 단일 학기만 지원)
create table public.semesters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  created_at timestamptz not null default now(),
  unique (user_id)
);

alter table public.semesters enable row level security;

create policy "semesters are visible to their owner"
  on public.semesters for select
  using (auth.uid() = user_id);

create policy "semesters are upsertable by their owner"
  on public.semesters for insert
  with check (auth.uid() = user_id);

create policy "semesters are editable by their owner"
  on public.semesters for update
  using (auth.uid() = user_id);

-- 과목별 수업 시간 (한 과목이 주 2~3회 수업일 수 있으므로 별도 테이블)
create table public.course_meetings (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0=일요일 ... 6=토요일
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now()
);

create index course_meetings_course_id_idx on public.course_meetings (course_id);

alter table public.course_meetings enable row level security;

create policy "course_meetings are visible to the course owner"
  on public.course_meetings for select
  using (
    exists (
      select 1 from public.courses
      where courses.id = course_meetings.course_id
        and courses.user_id = auth.uid()
    )
  );

create policy "course_meetings are insertable by the course owner"
  on public.course_meetings for insert
  with check (
    exists (
      select 1 from public.courses
      where courses.id = course_meetings.course_id
        and courses.user_id = auth.uid()
    )
  );

create policy "course_meetings are deletable by the course owner"
  on public.course_meetings for delete
  using (
    exists (
      select 1 from public.courses
      where courses.id = course_meetings.course_id
        and courses.user_id = auth.uid()
    )
  );
