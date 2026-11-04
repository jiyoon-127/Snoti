-- 리포트의 "깨졌을 때 회복했나"와 이행률 계산을 위한 표시 (파일럿 검증 계획 2절).

-- 재조정으로 지금 자리에 온 공부에 그 시각을 남긴다 — "다시 배치한 공부 중 실제로 한 것"을 세려고.
alter table public.schedule_blocks
  add column if not exists rebalanced_at timestamptz;

-- 새 공부로 다시 배치되어 대체된 원래 공부 — 이행률에서 원래 공부와 새 공부의 예정 시간이 이중으로
-- 세어지지 않게, 대체된 공부는 실제로 한 만큼만 계획으로 본다.
alter table public.schedule_blocks
  add column if not exists replaced_by_rebalance boolean not null default false;
