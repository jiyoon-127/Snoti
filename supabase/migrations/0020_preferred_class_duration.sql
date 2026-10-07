-- 수업 시간을 추가할 때 "시작 시각 + 90분"으로 끝 시각을 자동 채워주던 걸, 사용자가 실제로
-- 설정한 수업 길이에 맞춰 점점 개인화되게 한다. 기본값은 KAIST 한 교시(75분)로 맞추고,
-- 사용자가 수업 시간을 저장할 때마다 이 값을 그 수업 길이로 갱신해서, 다음에 새 수업 시간을
-- 추가할 때는 마지막으로 쓴 길이가 기본으로 들어가게 한다.
alter table public.profiles add column preferred_class_duration_minutes integer not null default 75;
