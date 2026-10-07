-- 같은 과목 안에서 마감일이 같은 과제 두 개가, 사실 같은 과제를 가리키는 걸 수도 있다고
-- 표시해둔다(강의계획서로 들어온 과제 + "시험 대신 과제로 대체"로 수동 추가한 과제가 같은
-- 걸 가리키는데 이름만 다른 경우 등). 캘린더 가져오기의 possible_duplicate_of_assignment_id와
-- 같은 패턴이지만, 대상이 schedule_blocks가 아니라 같은 테이블(assignments) 안의 다른 행이라
-- 자기참조 FK로 둔다.
alter table public.assignments
  add column possible_duplicate_of_assignment_id uuid references public.assignments (id) on delete set null;
