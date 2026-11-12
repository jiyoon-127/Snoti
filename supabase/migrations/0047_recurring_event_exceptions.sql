-- Native recurring events are materialized in schedule_blocks. Keep the rules intact,
-- and remove only the generated occurrences on an excluded KST date. All calendar,
-- availability and AI readers therefore see the same effective schedule.
create table public.recurring_event_exceptions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses (id) on delete cascade,
  routine_id uuid references public.routines (id) on delete cascade,
  occurrence_date date not null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(course_id, routine_id) = 1),
  unique (course_id, occurrence_date),
  unique (routine_id, occurrence_date)
);

alter table public.recurring_event_exceptions enable row level security;

create policy "recurring exceptions are visible to their owner"
  on public.recurring_event_exceptions for select to authenticated
  using (
    exists (select 1 from public.courses c where c.id = recurring_event_exceptions.course_id and c.user_id = auth.uid())
    or exists (select 1 from public.routines r where r.id = recurring_event_exceptions.routine_id and r.user_id = auth.uid())
  );

create policy "recurring exceptions are insertable by their owner"
  on public.recurring_event_exceptions for insert to authenticated
  with check (
    exists (select 1 from public.courses c where c.id = recurring_event_exceptions.course_id and c.user_id = auth.uid())
    or exists (select 1 from public.routines r where r.id = recurring_event_exceptions.routine_id and r.user_id = auth.uid())
  );

-- Immutable through the app: no UPDATE/DELETE policy. Parent deletion cascades.
grant select, insert on public.recurring_event_exceptions to authenticated;

create function public.apply_recurring_event_exception()
returns trigger
language plpgsql
security invoker set search_path = ''
as $$
begin
  -- Use the same parent lock as materialization so regeneration and cancellation
  -- cannot race and bring a cancelled occurrence back.
  if new.routine_id is not null then
    perform 1 from public.routines where id = new.routine_id for update;
  else
    perform 1 from public.courses where id = new.course_id for update;
  end if;

  delete from public.schedule_blocks b
  where b.calendar_import_id is null
    and (b.starts_at at time zone 'Asia/Seoul')::date = new.occurrence_date
    and (
      (new.routine_id is not null and b.tone = 'routine' and b.routine_id = new.routine_id)
      or (new.course_id is not null and b.tone = 'class' and b.course_id = new.course_id)
    );
  return new;
end;
$$;

-- BEFORE also cleans materialized rows on an idempotent ON CONFLICT DO NOTHING.
-- RLS/FK/check failures roll back the deletion together with the exception insert.
create trigger apply_recurring_event_exception
  before insert on public.recurring_event_exceptions
  for each row execute function public.apply_recurring_event_exception();

create function public.skip_excepted_recurring_block()
returns trigger
language plpgsql
security invoker set search_path = ''
as $$
begin
  -- Imported events retain their existing ownership and synchronization behavior.
  if new.calendar_import_id is not null then return new; end if;

  if new.tone = 'routine' and new.routine_id is not null then
    perform 1 from public.routines where id = new.routine_id for update;
    if exists (
      select 1 from public.recurring_event_exceptions e
      where e.routine_id = new.routine_id
        and e.occurrence_date = (new.starts_at at time zone 'Asia/Seoul')::date
    ) then
      if tg_op = 'UPDATE' then
        raise exception '이 날짜는 삭제된 반복 일정이에요. 다른 날짜를 선택해주세요.' using errcode = '23514';
      end if;
      return null;
    end if;
  elsif new.tone = 'class' and new.course_id is not null then
    perform 1 from public.courses where id = new.course_id for update;
    if exists (
      select 1 from public.recurring_event_exceptions e
      where e.course_id = new.course_id
        and e.occurrence_date = (new.starts_at at time zone 'Asia/Seoul')::date
    ) then
      if tg_op = 'UPDATE' then
        raise exception '이 날짜는 삭제된 반복 일정이에요. 다른 날짜를 선택해주세요.' using errcode = '23514';
      end if;
      return null;
    end if;
  end if;
  return new;
end;
$$;

create trigger skip_excepted_recurring_block
  before insert or update of starts_at, tone, course_id, routine_id, calendar_import_id
  on public.schedule_blocks
  for each row execute function public.skip_excepted_recurring_block();

-- Deleting the recurring CLASS series must preserve the course, assignments and
-- study sessions. Do both deletions in one transaction, under the caller's RLS.
create function public.delete_course_recurring_schedule(p_course_id uuid)
returns void
language plpgsql
security invoker set search_path = ''
as $$
begin
  perform 1 from public.courses where id = p_course_id and user_id = auth.uid() for update;
  if not found then
    raise exception '과목을 찾을 수 없어요.' using errcode = '42501';
  end if;
  delete from public.course_meetings where course_id = p_course_id;
  delete from public.schedule_blocks
  where course_id = p_course_id and tone = 'class' and calendar_import_id is null;
end;
$$;

revoke all on function public.apply_recurring_event_exception() from public;
revoke all on function public.skip_excepted_recurring_block() from public;
revoke all on function public.delete_course_recurring_schedule(uuid) from public;
grant execute on function public.delete_course_recurring_schedule(uuid) to authenticated;
