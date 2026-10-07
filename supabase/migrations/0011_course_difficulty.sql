-- 작업명세서 #23: 완료 시점에 남기는 "체감 난이도"(1=쉬움 2=적당함 3=어려움)를
-- schedule_blocks에 같이 저장한다 (status/actual_minutes와 같은 방식).
alter table public.schedule_blocks
  add column perceived_difficulty smallint check (perceived_difficulty between 1 and 3);
