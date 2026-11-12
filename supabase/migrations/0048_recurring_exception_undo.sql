-- Preserve the deleted occurrences for an atomic undo. The client displays the
-- snapshot only for its current calendar visit; exceptions still persist normally.
alter table public.recurring_event_exceptions
  add column deleted_blocks jsonb not null default '[]'::jsonb;

create or replace function public.apply_recurring_event_exception()
returns trigger
language plpgsql
security invoker set search_path = ''
as $$
declare caller uuid := auth.uid();
begin
  if caller is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;
  if num_nonnulls(new.course_id, new.routine_id) <> 1 then
    raise exception '반복 일정 원본을 하나만 지정해주세요.' using errcode = '22023';
  end if;
  -- Same lock order as replace_exam_plan. Acquire BEFORE parent row locks so
  -- cancellation, restoration and AI writes cannot deadlock in opposite orders.
  lock table public.courses, public.schedule_blocks in share row exclusive mode;
  if new.routine_id is not null then
    perform 1 from public.routines where id = new.routine_id and user_id = caller for update;
  else
    perform 1 from public.courses where id = new.course_id and user_id = caller for update;
  end if;
  if not found then
    raise exception '본인 소유의 반복 일정만 삭제할 수 있어요.' using errcode = '42501';
  end if;

  -- Never trust a snapshot supplied by a client. Capture only the caller's rows,
  -- and remove them in the same statement/transaction as the exception insert.
  with removed as (
    delete from public.schedule_blocks b
    where b.user_id = caller
      and b.calendar_import_id is null
      and (b.starts_at at time zone 'Asia/Seoul')::date = new.occurrence_date
      and (
        (new.routine_id is not null and b.tone = 'routine' and b.routine_id = new.routine_id)
        or (new.course_id is not null and b.tone = 'class' and b.course_id = new.course_id)
      )
    returning b.*
  )
  select coalesce(jsonb_agg(to_jsonb(removed) order by starts_at, id), '[]'::jsonb)
    into new.deleted_blocks from removed;
  return new;
end;
$$;

-- Keep the same lock order for the application's full routine deletion too.
-- This replaces two separate client writes with one atomic transaction.
create function public.delete_routine_recurring_schedule(p_routine_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare caller uuid := auth.uid();
begin
  lock table public.courses, public.schedule_blocks in share row exclusive mode;
  perform 1 from public.routines where id = p_routine_id and user_id = caller for update;
  if not found then
    raise exception '정기 일정을 찾을 수 없어요.' using errcode = '42501';
  end if;
  delete from public.schedule_blocks where routine_id = p_routine_id and user_id = caller;
  delete from public.routines where id = p_routine_id and user_id = caller;
end;
$$;
revoke all on function public.delete_routine_recurring_schedule(uuid) from public;
grant execute on function public.delete_routine_recurring_schedule(uuid) to authenticated;

-- One RPC ensures a missing migration fails BEFORE cancelling any occurrences.
-- ON CONFLICT retries preserve the first deletion's snapshot and exception ID.
create function public.cancel_recurring_occurrence(
  p_course_id uuid, p_routine_id uuid, p_occurrence_date date
)
returns jsonb
language plpgsql
security invoker set search_path = ''
as $$
declare
  result public.recurring_event_exceptions;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;
  if num_nonnulls(p_course_id, p_routine_id) <> 1 or p_occurrence_date is null then
    raise exception '반복 일정과 삭제 날짜를 확인해주세요.' using errcode = '22023';
  end if;
  insert into public.recurring_event_exceptions(course_id, routine_id, occurrence_date)
    values (p_course_id, p_routine_id, p_occurrence_date)
    on conflict do nothing
    returning * into result;
  if result.id is null then
    select * into result from public.recurring_event_exceptions e
    where e.course_id is not distinct from p_course_id
      and e.routine_id is not distinct from p_routine_id
      and e.occurrence_date = p_occurrence_date;
  end if;
  return jsonb_build_object('id', result.id, 'blocks', result.deleted_blocks);
end;
$$;

-- There is deliberately no general DELETE/UPDATE policy on exceptions.
-- The only undo entrypoint checks ownership, locks the same parent as generation,
-- then restores the server-captured snapshot together with removing the exception.
create function public.restore_recurring_occurrence(p_exception_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  saved public.recurring_event_exceptions;
  caller uuid := auth.uid();
  valid_count bigint;
begin
  if caller is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;
  -- Blocks all schedule INSERT/UPDATE/DELETE while checking and restoring, even
  -- writers that do not use these RPCs. Ordinary SELECTs remain available.
  -- Keep this order aligned with replace_exam_plan and the cancellation trigger.
  lock table public.courses, public.schedule_blocks in share row exclusive mode;
  select e.* into saved from public.recurring_event_exceptions e
  where e.id = p_exception_id and (
    exists (select 1 from public.routines r where r.id = e.routine_id and r.user_id = caller)
    or exists (select 1 from public.courses c where c.id = e.course_id and c.user_id = caller)
  );
  -- A completed undo (or a series deleted in another tab) is safe to retry.
  if not found then return; end if;

  if saved.routine_id is not null then
    perform 1 from public.routines where id = saved.routine_id and user_id = caller for update;
  else
    perform 1 from public.courses where id = saved.course_id and user_id = caller for update;
  end if;
  if not found then return; end if;

  -- Re-read under lock: a stale snapshot must never recreate a retired exception.
  select * into saved from public.recurring_event_exceptions where id = p_exception_id for update;
  if not found then return; end if;

  if jsonb_typeof(saved.deleted_blocks) <> 'array' or jsonb_array_length(saved.deleted_blocks) = 0 then
    raise exception '삭제 당시 일정 정보가 없어 복원할 수 없어요.' using errcode = '22023';
  end if;
  select count(*) into valid_count
  from jsonb_populate_recordset(null::public.schedule_blocks, saved.deleted_blocks) r
  where r.id is not null and r.user_id = caller
    and r.calendar_import_id is null and r.starts_at < r.ends_at
    and (r.starts_at at time zone 'Asia/Seoul')::date = saved.occurrence_date
    and ((saved.routine_id is not null and r.tone = 'routine' and r.routine_id = saved.routine_id)
      or (saved.course_id is not null and r.tone = 'class' and r.course_id = saved.course_id));
  if valid_count <> jsonb_array_length(saved.deleted_blocks) then
    raise exception '복원할 일정 정보를 확인할 수 없어요.' using errcode = '22023';
  end if;

  -- Half-open intervals: ending exactly when another starts is allowed. Check
  -- absolute timestamps, including overnight events and non-KST stored offsets.
  if exists (
    select 1 from jsonb_populate_recordset(null::public.schedule_blocks, saved.deleted_blocks) r
    join public.schedule_blocks b on b.user_id = caller
      and b.starts_at < r.ends_at and b.ends_at > r.starts_at
  ) then
    raise exception '해당 시간에 다른 일정이 있어 되돌릴 수 없어요. 겹치는 일정을 옮긴 뒤 다시 시도해주세요.'
      using errcode = '23P01', detail = 'recurring_occurrence_restore_conflict';
  end if;

  -- No changes occur until ownership, snapshot validity and conflicts pass.
  -- Any INSERT/constraint error also rolls back exception removal atomically.
  delete from public.recurring_event_exceptions where id = p_exception_id;

  insert into public.schedule_blocks
  select restored.*
  from jsonb_populate_recordset(null::public.schedule_blocks, saved.deleted_blocks) restored
  where restored.user_id = caller
    and restored.calendar_import_id is null
    and (restored.starts_at at time zone 'Asia/Seoul')::date = saved.occurrence_date
    and (
      (saved.routine_id is not null and restored.tone = 'routine' and restored.routine_id = saved.routine_id)
      or (saved.course_id is not null and restored.tone = 'class' and restored.course_id = saved.course_id)
    );

  -- The normal INSERT trigger initializes this flag from is_ai_placed. A moved
  -- occurrence can have a different original value; undo must preserve history.
  update public.schedule_blocks b
    set originally_ai_placed = r.originally_ai_placed
  from jsonb_populate_recordset(null::public.schedule_blocks, saved.deleted_blocks) r
  where b.id = r.id and b.user_id = caller;
end;
$$;

revoke all on function public.cancel_recurring_occurrence(uuid, uuid, date) from public;
revoke all on function public.restore_recurring_occurrence(uuid) from public;
grant execute on function public.cancel_recurring_occurrence(uuid, uuid, date) to authenticated;
grant execute on function public.restore_recurring_occurrence(uuid) to authenticated;

-- A full class-series deletion also retires pending undo records. Otherwise an
-- old calendar tab could undo a date after the user deleted the entire series.
create or replace function public.delete_course_recurring_schedule(p_course_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare caller uuid := auth.uid();
begin
  lock table public.courses, public.schedule_blocks in share row exclusive mode;
  perform 1 from public.courses where id = p_course_id and user_id = caller for update;
  if not found then
    raise exception '과목을 찾을 수 없어요.' using errcode = '42501';
  end if;
  delete from public.course_meetings where course_id = p_course_id;
  delete from public.schedule_blocks
  where course_id = p_course_id and user_id = caller and tone = 'class' and calendar_import_id is null;
  delete from public.recurring_event_exceptions where course_id = p_course_id;
end;
$$;
