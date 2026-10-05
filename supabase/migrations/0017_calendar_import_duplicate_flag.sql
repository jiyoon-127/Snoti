-- 캘린더 가져오기(KLMS 등)로 새로 생긴 일정이, 이미 등록해둔 과제와 같은 걸 수도 있다는 걸
-- 표시해두는 칸. 자동으로 합치지는 않는다 — 제목 표기가 서로 달라서("과제3" vs "Homework #3")
-- 기계적으로 100% 확신할 수 없고, 잘못 합치면 실제로 다른 두 과제를 하나로 지워버릴 수 있기
-- 때문이다. 대신 "혹시 같은 거예요?"라고 사용자에게 한 번 확인받는 용도로만 쓴다.
alter table public.schedule_blocks
  add column possible_duplicate_of_assignment_id uuid references public.assignments (id) on delete set null;

create index schedule_blocks_possible_duplicate_idx
  on public.schedule_blocks (possible_duplicate_of_assignment_id)
  where possible_duplicate_of_assignment_id is not null;
