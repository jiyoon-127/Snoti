-- 과제마다 "공부 시간 안 잡기" — 과제 상세의 "공부 시간 모두 빼기", 빠른 추가의 "공부 시간 자동으로 안 잡기".
-- 학기 공부 계획(/api/schedule/generate)은 공부 일정이 없는 과제를 찾아 자동으로 채우는데, 이 표시가 있으면 건너뛴다.
-- 사용자가 그 과제에 공부 시간을 직접 다시 잡으면 표시를 푼다(assignmentPlacement.ts).
alter table public.assignments
  add column skip_study_placement boolean not null default false;
