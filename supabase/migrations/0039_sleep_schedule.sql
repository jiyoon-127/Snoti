-- 사용자별 수면 시간 (작업 명세서 #26, implementation.md 4.2/4.5절).
-- 지금까지 AI 배치는 모든 사용자에게 08:00~23:00 고정 범위에서만 빈 시간을 찾았다. 취침/기상
-- 시각을 받으면 "기상 1시간 후 ~ 취침 1시간 전"으로 사용자마다 탐색 범위를 좁힌다.
-- 둘 다 "HH:mm" 문자열. null이면(입력 안 했으면) 기존 고정 범위를 그대로 쓴다.
alter table public.profiles
  add column bedtime text check (bedtime ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column wake_time text check (wake_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
