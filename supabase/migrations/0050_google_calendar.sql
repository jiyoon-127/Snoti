-- Private OAuth credentials, per-calendar checkpoints and export receipts.
create table public.google_calendar_links (
  user_id uuid primary key references auth.users on delete cascade,
  state jsonb not null default '{}',
  lease uuid,
  lease_until timestamptz
);
alter table public.google_calendar_links enable row level security;
revoke all on public.google_calendar_links from public, anon, authenticated;
grant select, insert, update, delete on public.google_calendar_links to service_role;

create table public.google_free_events (
  id uuid primary key,
  user_id uuid not null references auth.users on delete cascade,
  title text not null, starts_at timestamptz not null, ends_at timestamptz not null
);
alter table public.google_free_events enable row level security;
revoke all on public.google_free_events from public, anon, authenticated;
grant select on public.google_free_events to authenticated;
grant all on public.google_free_events to service_role;
create policy own_free_events on public.google_free_events for select to authenticated using (user_id = auth.uid());
create index on public.google_free_events(user_id, starts_at);

alter table public.schedule_blocks add column google_external boolean not null default false;
create policy google_read_only_updates on public.schedule_blocks as restrictive for update to authenticated
using (not google_external) with check (not google_external);
create policy google_read_only_deletes on public.schedule_blocks as restrictive for delete to authenticated using (not google_external);
create policy google_read_only_inserts on public.schedule_blocks as restrictive for insert to authenticated with check (not google_external);

-- Commit the cursor and its fully paginated projection together. A stale worker cannot publish.
create function public.google_calendar_checkpoint(p_user uuid, p_lease uuid, p_state jsonb, p_rows jsonb default null)
returns void language plpgsql set search_path = '' as $$
begin
  update public.google_calendar_links set state=p_state, lease_until=now()+interval '3 minutes'
    where user_id=p_user and lease=p_lease and lease_until>now();
  if not found then raise exception 'Google Calendar sync lease expired'; end if;
  if p_rows is null then return; end if;
  delete from public.schedule_blocks b where user_id=p_user and google_external
    and not exists(select 1 from jsonb_array_elements(p_rows) e where (e->>'id')::uuid=b.id and (e->>'busy')::boolean);
  delete from public.google_free_events where user_id=p_user;
  insert into public.google_free_events(id,user_id,title,starts_at,ends_at)
    select (e->>'id')::uuid,p_user,e->>'title',(e->>'start')::timestamptz,(e->>'end')::timestamptz
    from jsonb_array_elements(p_rows) e where not (e->>'busy')::boolean;
  insert into public.schedule_blocks(id,user_id,title,tone,starts_at,ends_at,is_locked,google_external,external_category)
    select (e->>'id')::uuid,p_user,e->>'title','personal',(e->>'start')::timestamptz,(e->>'end')::timestamptz,true,true,'google'
    from jsonb_array_elements(p_rows) e where (e->>'busy')::boolean
    on conflict (id) do update set title=excluded.title, starts_at=excluded.starts_at, ends_at=excluded.ends_at
    where schedule_blocks.user_id=p_user and schedule_blocks.google_external;
end $$;
revoke all on function public.google_calendar_checkpoint(uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.google_calendar_checkpoint(uuid,uuid,jsonb,jsonb) to service_role;

-- A preview may be open while another device imports a new busy event.
create function public.check_google_study_overlap() returns trigger language plpgsql set search_path='' as $$
begin
  if new.tone='study' and new.is_ai_placed and exists (
    select 1 from public.schedule_blocks b where b.user_id=new.user_id and b.google_external
      and b.starts_at < new.ends_at and b.ends_at > new.starts_at
  ) then raise exception 'Google 일정이 변경되었어요. 계획을 다시 계산해주세요.'; end if;
  return new;
end $$;
create trigger check_google_study_overlap before insert or update of starts_at,ends_at on public.schedule_blocks
for each row execute function public.check_google_study_overlap();

