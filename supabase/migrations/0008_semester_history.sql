-- 지금까지는 학기가 사용자당 1개만 저장됐다(unique(user_id) + 매번 덮어쓰기).
-- "지난 학기 대비" 리포트를 만들려면 지난 학기 기록이 남아있어야 하므로,
-- 여러 학기를 저장할 수 있게 바꾸고 "지금 진행 중인 학기"만 is_current로 표시한다.

alter table public.semesters drop constraint if exists semesters_user_id_key;
alter table public.semesters add column is_current boolean not null default true;

-- 사용자당 "현재 학기"는 항상 최대 1개여야 하므로, 부분 유니크 인덱스로 강제한다
-- (지난 학기들은 is_current=false로 여러 개 쌓여도 상관없다).
create unique index semesters_one_current_per_user
  on public.semesters (user_id)
  where is_current;
