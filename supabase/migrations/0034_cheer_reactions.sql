-- 응원을 보낼 때 "불" 하나만 있던 걸 불/하트/메롱/좋아요/슬퍼요 중에 고를 수 있게 한다.
-- 기존 행은 전부 지금까지의 유일한 반응이었던 'fire'로 채운다(default로 처리).
alter table public.cheers add column reaction text not null default 'fire'
  check (reaction in ('fire', 'heart', 'tongue', 'like', 'sad'));

-- 응원 알림 문구도 "~님이 응원을 보냈어요"로 뭉뚱그리지 않고 어떤 반응인지 담아 보낼 수 있게,
-- today_summary 알림과 같은 방식으로 payload에 반응 종류를 실어 보낸다.
create or replace function public.notify_cheer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, actor_user_id, type, payload)
  values (new.to_user_id, new.from_user_id, 'cheer', jsonb_build_object('reaction', new.reaction));
  return new;
end;
$$;
