-- 029: Push notifications
--
-- Each phone or browser that turns notifications on stores its Web Push
-- subscription here (one row per device). The API sends notifications with
-- the server's VAPID key; a subscription is useless to anyone without that
-- key, but rows are still only visible to their owner.
--
-- * save_push_subscription / forget_push_subscription: the signed-in user's own devices.
-- * push_targets: devices of the festival's members who should hear about an
--   event (by permission and/or named users), never the person who did it.
-- * drop_push_endpoints: removes devices the push service reports as gone.

create table if not exists public.push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.users (id) on delete cascade,
  endpoint      text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh        text not null check (length(p256dh) between 40 and 200),
  auth          text not null check (length(auth) between 10 and 100),
  user_agent    text check (length(user_agent) <= 300),
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_own_select on public.push_subscriptions;
create policy push_subscriptions_own_select on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());

drop policy if exists push_subscriptions_own_delete on public.push_subscriptions;
create policy push_subscriptions_own_delete on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid());

revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;


create or replace function public.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  -- A device belongs to whoever signed in on it last.
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
     set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
         user_agent = excluded.user_agent, last_seen_at = now();
  -- At most 10 devices a person.
  delete from public.push_subscriptions
   where user_id = auth.uid()
     and id not in (select id from public.push_subscriptions where user_id = auth.uid() order by last_seen_at desc limit 10);
end;
$$;


create or replace function public.forget_push_subscription(p_endpoint text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;


create or replace function public.push_targets(
  p_festival uuid, p_permission text default null, p_users uuid[] default '{}'
)
returns table (endpoint text, p256dh text, auth text)
language sql
stable
security definer
set search_path = public
as $$
  select s.endpoint, s.p256dh, s.auth
    from public.push_subscriptions s
   where public.is_festival_member(p_festival)
     and s.user_id <> auth.uid()
     and s.user_id in (
       select m.user_id
         from public.festival_members m
         join public.roles r on r.code = m.role_code
        where m.festival_id = p_festival
          and m.is_active
          and (
            (p_permission is not null and (p_permission = any (r.permissions) or '*' = any (r.permissions)))
            or m.user_id = any (coalesce(p_users, '{}'))
          )
     );
$$;


create or replace function public.drop_push_endpoints(p_festival uuid, p_endpoints text[])
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_subscriptions s
   where s.endpoint = any (p_endpoints)
     and public.is_festival_member(p_festival)
     and exists (select 1 from public.festival_members m where m.festival_id = p_festival and m.user_id = s.user_id);
$$;


revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
revoke all on function public.forget_push_subscription(text) from public, anon;
revoke all on function public.push_targets(uuid, text, uuid[]) from public, anon;
revoke all on function public.drop_push_endpoints(uuid, text[]) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.forget_push_subscription(text) to authenticated;
grant execute on function public.push_targets(uuid, text, uuid[]) to authenticated;
grant execute on function public.drop_push_endpoints(uuid, text[]) to authenticated;
