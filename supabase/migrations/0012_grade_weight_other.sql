-- 중간/기말/과제 외에 출석·참여 등으로 따로 떼서 보고 싶다는 요청 반영.
alter table public.courses
  add column grade_weight_other numeric not null default 0;
