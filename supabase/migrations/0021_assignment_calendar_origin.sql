-- 캘린더 동기화가 "자동으로 만들어낸" 과제를 구분해둔다 — 수동으로(강의계획서 업로드,
-- 직접 입력) 등록한 과제는 캘린더 가져오기를 지워도 절대 같이 지워지면 안 되지만, 동기화
-- 자체가 만든 과제는 그 캘린더 가져오기를 지우면 같이 정리되는 게 맞다. on delete cascade라서
-- calendar_imports 행 하나를 지우면 그 동기화가 만든 과제들도 자동으로 함께 지워진다.
alter table public.assignments
  add column created_from_calendar_import_id uuid references public.calendar_imports (id) on delete cascade;
