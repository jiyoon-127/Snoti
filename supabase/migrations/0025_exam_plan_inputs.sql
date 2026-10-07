-- 시험 탭의 "시험 대비 플랜" 화면에서 쓰는 입력값. 시험 범위/예상 학습 시간은 과목 정보
-- 어디에도 없어서(강의계획서에도 "몇 장까지"는 안 나옴) 사용자가 그 화면에서 직접 입력한다.
alter table public.courses
  add column midterm_scope text,
  add column midterm_estimated_hours numeric,
  add column final_scope text,
  add column final_estimated_hours numeric;
