-- 학기 이름을 자동 계산("N학기") 대신 사용자가 직접 정해서 쓸 수 있게 한다. null이면(한 번도
-- 직접 입력한 적 없으면) 기존처럼 시작일 기준으로 자동 계산한 이름을 그대로 보여준다
-- (semesters.ts의 effectiveSemesterLabel).
alter table public.semesters add column custom_label text;
