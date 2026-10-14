-- 프로필 아바타(실루엣) 뒷배경 색을 회원가입할 때, 그리고 설정 화면에서 나중에도 고를 수 있게
-- 한다. null이면(아직 한 번도 고른 적 없으면) 기존처럼 user id 해시로 정해지는 색을 그대로 쓴다
-- (friends.ts의 avatarColorFor) — 그래서 기존 사용자는 아무것도 안 바뀐다.
alter table public.profiles add column avatar_color text;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_color)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
      nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
      nullif(trim(new.raw_user_meta_data->>'name'), ''),
      '하루'
    ),
    nullif(trim(new.raw_user_meta_data->>'avatar_color'), '')
  );
  return new;
end;
$$;
