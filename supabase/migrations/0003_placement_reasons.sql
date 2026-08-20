-- AI가 study 블록을 자동 배치할 때, 어떤 과제/시험 때문인지(assignment_id)와
-- 왜 이 시간에 배치했는지(placement_reasons)를 함께 저장한다.
alter table public.schedule_blocks
  add column assignment_id uuid references public.assignments (id) on delete set null,
  add column placement_reasons jsonb;
