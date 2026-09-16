-- 캘린더 가져오기(calendar_imports)에 "자동 정기 동기화" on/off 컬럼 추가.
-- 기본값 false — 사용자가 설정 화면에서 명시적으로 켜야만 자동 동기화가 동작한다 (옵트인 원칙 유지).
alter table public.calendar_imports
  add column auto_sync_enabled boolean not null default false;
