-- 반복 일정 하루 삭제(휴강)를 되돌릴 때 그 시간에 다른 일정이 있으면, 예전엔 되돌리기 자체를 막았다.
-- 휴강을 되돌린다는 건 수업이 다시 생겼다는 뜻이라, 사용자가 확인하면 겹친 채로 되돌리고 겹친 공부는
-- 앱이 다른 시간으로 옮긴다(CalendarUndoProvider). p_allow_overlap이 false(기본)이면 0048과 똑같이
-- 겹칠 때 23P01 recurring_occurrence_restore_conflict로 멈춘다 — 이 SQL 전에 배포돼도 기존 동작은 같다.
-- 인자를 하나 더 받으므로 0048의 함수를 지우고 새로 만든다(같은 이름이 두 개면 호출이 모호해진다).
-- 0048은 다시 실행하지 않는다.

drop function public.restore_recurring_occurrence(uuid);

create function public.restore_recurring_occurrence(p_exception_id uuid, p_allow_overlap boolean default false)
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
  -- 사용자가 겹쳐도 되돌리기로 확인했으면(p_allow_overlap) 이 검사를 건너뛴다.
  if not p_allow_overlap and exists (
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

revoke all on function public.restore_recurring_occurrence(uuid, boolean) from public;
grant execute on function public.restore_recurring_occurrence(uuid, boolean) to authenticated;
