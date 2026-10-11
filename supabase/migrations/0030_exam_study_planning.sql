-- 기존 과목/일정을 확장한다. 기존 시험 블록은 식별 근거가 없으므로 자동 분류/삭제하지 않는다.
alter table public.courses add column exam_plan_settings jsonb not null default '{}'::jsonb;
alter table public.schedule_blocks
  add column exam_kind text check (exam_kind in ('midterm', 'final')),
  add column is_locked boolean not null default false;

-- 미리보기와 실제 저장 사이의 편집/완료/재요청을 검출하고 교체 전체를 원자적으로 수행한다.
create function public.replace_exam_plan(
  expected_blocks jsonb, expected_courses jsonb, replace_ids uuid[],
  new_blocks jsonb, course_settings jsonb
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  current_blocks jsonb;
  current_courses jsonb;
  item jsonb;
begin
  if owner_id is null then raise exception '로그인이 필요해요.'; end if;
  -- 다른 캘린더 저장 경로도 보호한다. 계산/AI 호출은 이 짧은 트랜잭션 밖에서 수행한다.
  lock table public.courses, public.schedule_blocks in share row exclusive mode;
  select coalesce(jsonb_agg(to_jsonb(b) order by b.id), '[]'::jsonb) into current_blocks
    from public.schedule_blocks b where b.user_id = owner_id;
  select coalesce(jsonb_agg(to_jsonb(c) order by c.id), '[]'::jsonb) into current_courses
    from public.courses c where c.user_id = owner_id;
  if current_blocks <> expected_blocks or current_courses <> expected_courses then
    raise exception '일정이나 시험 정보가 변경됐어요. 계획을 다시 확인해주세요.';
  end if;
  if (select count(*) from public.schedule_blocks b where b.id = any(replace_ids)
      and b.user_id = owner_id and b.exam_kind is not null and b.tone = 'study'
      and b.is_ai_placed and not b.is_locked and b.status = 'scheduled' and b.starts_at > clock_timestamp())
      <> cardinality(replace_ids) then
    raise exception '이미 시작되거나 고정된 일정은 변경할 수 없어요.';
  end if;
  for item in select value from jsonb_array_elements(course_settings) loop
    update public.courses set exam_plan_settings = item->'settings',
      midterm_scope = item->>'midterm_scope', final_scope = item->>'final_scope',
      midterm_estimated_hours = (item->>'midterm_estimated_hours')::numeric,
      final_estimated_hours = (item->>'final_estimated_hours')::numeric
      where id = (item->>'id')::uuid and user_id = owner_id;
  end loop;
  delete from public.schedule_blocks where user_id = owner_id and id = any(replace_ids);
  for item in select value from jsonb_array_elements(new_blocks) loop
    if (item->>'starts_at')::timestamptz <= clock_timestamp()
      or (item->>'ends_at')::timestamptz <= (item->>'starts_at')::timestamptz
      or not exists (select 1 from public.courses c where c.id = (item->>'course_id')::uuid and c.user_id = owner_id)
      or exists (select 1 from public.schedule_blocks b where b.user_id = owner_id
        and b.starts_at < (item->>'ends_at')::timestamptz
        and b.ends_at > (item->>'starts_at')::timestamptz) then
      raise exception '배치할 시간이 변경됐어요. 계획을 다시 확인해주세요.';
    end if;
    insert into public.schedule_blocks(user_id, course_id, title, tone, starts_at, ends_at, is_ai_placed, exam_kind, placement_reasons)
      values(owner_id, (item->>'course_id')::uuid, item->>'title', 'study',
        (item->>'starts_at')::timestamptz, (item->>'ends_at')::timestamptz, true,
        item->>'exam_kind', item->'placement_reasons');
  end loop;
end;
$$;
revoke all on function public.replace_exam_plan(jsonb,jsonb,uuid[],jsonb,jsonb) from public, anon;
grant execute on function public.replace_exam_plan(jsonb,jsonb,uuid[],jsonb,jsonb) to authenticated;
