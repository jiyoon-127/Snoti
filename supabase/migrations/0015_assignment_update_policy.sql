-- assignments엔 원래 select/insert/delete만 있고 update 정책이 없어서(지금까지는 목록 전체를
-- 지우고 다시 넣는 방식으로만 "수정"해왔다), 캘린더에서 일정 하나에 연결된 과제를 그 자리에서
-- 바로 고치려면(제목/마감일/마감 시각) id가 그대로 유지되는 진짜 update가 필요하다.
create policy "assignments are updatable by the course owner"
  on public.assignments for update
  using (
    exists (
      select 1 from public.courses
      where courses.id = assignments.course_id
        and courses.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.courses
      where courses.id = assignments.course_id
        and courses.user_id = auth.uid()
    )
  );
