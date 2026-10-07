-- 과제 마감 "시각"까지 받을 수 있게 한다 (기존 due_date는 날짜만 있었음).
-- null이면 시각 미지정 — 그런 과제는 "다가오는 과제" 목록엔 그대로 보이지만,
-- 홈 화면 "오늘의 일정" 타임라인에는(정확한 시각이 있어야 줄을 세울 수 있어서) 올라가지 않는다.
alter table public.assignments add column due_time time;
