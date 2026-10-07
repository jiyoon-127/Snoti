-- 과목은 아니지만 매주 정해진 시간에 반복되는 일정(과외, 동아리 등)을 위한 테이블.
-- courses/course_meetings와 같은 구조를 쓰되, 시험·평가 비율·과제 같은 과목 전용 필드는 없다.
create table public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create index routines_user_id_idx on public.routines (user_id);

alter table public.routines enable row level security;

create policy "routines are visible to their owner"
  on public.routines for select
  using (auth.uid() = user_id);

create policy "routines are insertable by their owner"
  on public.routines for insert
  with check (auth.uid() = user_id);

create policy "routines are updatable by their owner"
  on public.routines for update
  using (auth.uid() = user_id);

create policy "routines are deletable by their owner"
  on public.routines for delete
  using (auth.uid() = user_id);

create table public.routine_meetings (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references public.routines (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now()
);

create index routine_meetings_routine_id_idx on public.routine_meetings (routine_id);

alter table public.routine_meetings enable row level security;

create policy "routine_meetings are visible to the routine owner"
  on public.routine_meetings for select
  using (
    exists (
      select 1 from public.routines
      where routines.id = routine_meetings.routine_id
        and routines.user_id = auth.uid()
    )
  );

create policy "routine_meetings are insertable by the routine owner"
  on public.routine_meetings for insert
  with check (
    exists (
      select 1 from public.routines
      where routines.id = routine_meetings.routine_id
        and routines.user_id = auth.uid()
    )
  );

create policy "routine_meetings are deletable by the routine owner"
  on public.routine_meetings for delete
  using (
    exists (
      select 1 from public.routines
      where routines.id = routine_meetings.routine_id
        and routines.user_id = auth.uid()
    )
  );

-- schedule_blocks가 어느 정기 일정에서 만들어졌는지 추적 — 과목(course_id)과 같은 패턴으로
-- on delete set null, 캘린더 일정은 routines.ts의 deleteRoutine이 명시적으로 먼저 지운 뒤
-- 정기 일정 자체를 지운다(과목 삭제와 동일한 안전 순서).
alter table public.schedule_blocks add column routine_id uuid references public.routines (id) on delete set null;
