-- 캘린더를 다시 동기화할 때 "원본(외부 캘린더)에서 이 이벤트가 실제로 바뀌었는지"를 판단하기
-- 위한 스냅샷. 지금까지는 매번 title/starts_at/ends_at을 무조건 덮어써서, 사용자가 캘린더에서
-- 직접 손댄 적 없어도 매 동기화마다 같은 값을 다시 쓰고 있었다(비효율) — 더 중요하게는, 앞으로
-- "사용자가 손댄 건 안 건드리고 원본이 실제로 바뀐 것만 갱신"하려면, 지금 schedule_blocks의
-- title/starts_at/ends_at(사용자가 바꿨을 수도 있는 값)이 아니라 "마지막으로 동기화했을 때
-- 원본이 어떤 값이었는지"를 따로 기억해둬야 비교할 수 있다.
alter table public.schedule_blocks
  add column external_title text,
  add column external_starts_at timestamptz,
  add column external_ends_at timestamptz;
