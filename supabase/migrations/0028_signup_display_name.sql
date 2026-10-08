-- 회원가입 화면에서 이름을 받을 수 있게 됐다(이전엔 이메일/비밀번호만 받고 표시 이름은
-- 항상 기본값 '하루'로 깔렸음). supabase.auth.signUp의 options.data로 넘어온 display_name을
-- 트리거가 읽어서 profiles 행을 만들 때 바로 채워 넣는다 — "이메일 확인"이 켜져 있어서 가입
-- 직후엔 세션이 없는 경우에도(그래서 클라이언트에서 updateDisplayName을 바로 못 부르는 경우에도)
-- 이름이 비게 되지 않도록, 이 트리거 레벨에서 처리한다.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), '하루')
  );
  return new;
end;
$$;
