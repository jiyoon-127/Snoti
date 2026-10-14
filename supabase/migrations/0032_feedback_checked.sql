-- 백오피스에서 피드백을 확인했으면 체크 표시를 남길 수 있게 한다 — 안 그러면 매번 전체를
-- 다시 훑어야 해서 이미 본 건지 구분이 안 됐다. 일반 사용자는 수정할 일이 없어서(백오피스의
-- 서비스 롤 키로만 바꾼다) RLS 정책은 따로 추가하지 않는다.
alter table public.feedback add column is_checked boolean not null default false;
