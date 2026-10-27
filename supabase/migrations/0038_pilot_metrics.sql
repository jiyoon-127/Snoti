-- 파일럿 지표 측정 준비 (작업 명세서 #25).
-- 1) 배치 이유 노출 A/B 실험 그룹 — README의 "배치 이유 노출 효과" 지표용.
-- 2) 앱 접속 기록 — "2주차 재방문율" 지표용. streak_activity는 "공부를 완료한 날"만 남겨서
--    앱을 열기만 하고 공부는 안 한 날을 구분할 수 없었다.

-- 1) 실험 그룹. 지금까지 가입한 사람(팀·지인 테스터)은 기존과 똑같이 이유를 보도록 'reasons_shown'.
alter table public.profiles
  add column experiment_group text not null default 'reasons_shown'
  check (experiment_group in ('reasons_shown', 'reasons_hidden'));

-- 새로 가입하는 사람부터는 가입 순서대로 번갈아 배정한다 — 파일럿 규모(30~50명)에서는 무작위로
-- 나누면 한쪽으로 쏠릴 수 있어서, 번갈아 넣어 두 그룹 인원을 거의 같게 맞춘다.
create function public.assign_experiment_group()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  existing_count bigint;
begin
  select count(*) into existing_count from public.profiles;
  new.experiment_group := case when existing_count % 2 = 0 then 'reasons_shown' else 'reasons_hidden' end;
  return new;
end;
$$;

create trigger on_profile_assign_experiment_group
  before insert on public.profiles
  for each row execute function public.assign_experiment_group();

-- 2) 앱 접속 기록 — 하루 1행, 존재 여부로 "그날 앱을 열었는지"를 판단 (streak_activity와 같은 구조).
create table public.app_visits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  visit_date date not null,
  created_at timestamptz not null default now(),
  unique (user_id, visit_date)
);

alter table public.app_visits enable row level security;

create policy "app_visits are visible to their owner"
  on public.app_visits for select
  using (auth.uid() = user_id);

create policy "app_visits are insertable by their owner"
  on public.app_visits for insert
  with check (auth.uid() = user_id);
