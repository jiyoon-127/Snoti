-- 구글 로그인(OAuth)으로 가입하면 signUp의 options.data로 display_name을 직접 못 넘긴다 —
-- 대신 구글이 raw_user_meta_data에 "full_name"/"name"을 자동으로 넣어주니, display_name이
-- 없을 때 그걸 대신 쓰도록 폴백을 추가한다. 이메일 가입(0028)의 display_name이 최우선은 그대로.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
      nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
      nullif(trim(new.raw_user_meta_data->>'name'), ''),
      '하루'
    )
  );
  return new;
end;
$$;
