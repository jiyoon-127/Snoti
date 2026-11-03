-- 집중 시작 알림 하루 개수를 사용자가 고른다(설정 화면 1·2·3개, 기본 2개).
-- 실제로 보내는 개수는 이 값에서 연속 무시 횟수만큼 줄어든다(최소 1개, 3번 연속 무시면 꺼짐) —
-- 최근 반응 기록(focus_start_alerts)으로 그때그때 계산하므로 따로 저장하지 않는다.
alter table public.profiles
  add column if not exists focus_start_daily_limit smallint not null default 2
    check (focus_start_daily_limit between 1 and 3);
