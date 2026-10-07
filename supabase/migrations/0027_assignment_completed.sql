-- 과제를 "완료"로 표시할 수 있게 한다. 완료된 과제는 홈의 "다가오는 과제"와 과제 모아보기
-- 목록에서 더 이상 보이지 않는다(마감일이 지난 과제를 빼는 것과 같은 방식 — 이미 끝난 일을
-- 계속 보여줄 필요가 없다는 피드백).
alter table public.assignments add column is_completed boolean not null default false;
