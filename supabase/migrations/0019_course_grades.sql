-- 학기리포트에 "지금까지 들은 과목 + 학점 + 평점"을 보여주기 위한 칸. 성적은 학기가 끝나야
-- 나오는 경우가 많아서 둘 다 선택 입력(null 허용)이다.
alter table public.courses add column credit_hours integer;
alter table public.courses add column grade text;
