-- Competitor login foundation. Apply only to a dedicated project with anonymous Auth enabled.
create extension if not exists pgcrypto with schema extensions;

create table public.competitors (
  id uuid primary key default gen_random_uuid(),
  competitor_number text not null unique check (competitor_number ~ '^[0-9]{1,12}$'),
  full_name text not null,
  category text not null,
  audience text not null check (audience in ('adult', 'kids')),
  checked_in boolean not null default false,
  nickname text not null default '' check (length(nickname) <= 32),
  onboarded boolean not null default false,
  pin_digest text not null,
  pin_version integer not null default 1,
  created_at timestamptz not null default now()
);

create table public.competitor_sessions (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  competitor_id uuid not null references public.competitors(id) on delete cascade,
  pin_version integer not null,
  created_at timestamptz not null default now()
);
create index competitor_sessions_competitor_id_idx on public.competitor_sessions(competitor_id);

create table public.login_limits (
  scope text not null check (scope in ('competitor', 'network')),
  subject_hash text not null,
  attempts integer not null default 0,
  window_started timestamptz not null default now(),
  locked_until timestamptz,
  primary key (scope, subject_hash)
);

alter table public.competitors enable row level security;
alter table public.competitor_sessions enable row level security;
alter table public.login_limits enable row level security;

revoke all on public.competitors, public.competitor_sessions, public.login_limits from anon, authenticated;

create function public.current_competitor_id()
returns uuid language sql stable security definer set search_path = ''
as $$
  select c.id
  from public.competitor_sessions s
  join public.competitors c on c.id = s.competitor_id and c.pin_version = s.pin_version
  where s.auth_user_id = (select auth.uid())
  limit 1
$$;
revoke all on function public.current_competitor_id() from public;
grant execute on function public.current_competitor_id() to authenticated;

create policy competitor_reads_self on public.competitors
  for select to authenticated using (id = (select public.current_competitor_id()));
create policy competitor_updates_self on public.competitors
  for update to authenticated
  using (id = (select public.current_competitor_id()))
  with check (id = (select public.current_competitor_id()));

grant select (id, competitor_number, full_name, category, audience, checked_in, nickname, onboarded)
  on public.competitors to authenticated;
grant update (nickname, onboarded) on public.competitors to authenticated;

-- The Edge Function passes only a server-computed PIN digest and a verified Auth user ID.
create function public.claim_competitor(
  p_competitor_number text,
  p_pin_digest text,
  p_auth_user_id uuid,
  p_network_hash text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_competitor public.competitors%rowtype;
  v_account public.login_limits%rowtype;
  v_network public.login_limits%rowtype;
  v_now timestamptz := now();
  v_account_key text := encode(extensions.digest(p_competitor_number, 'sha256'), 'hex');
begin
  if p_competitor_number !~ '^[0-9]{1,12}$' or p_pin_digest !~ '^[0-9a-f]{64}$'
     or p_network_hash !~ '^[0-9a-f]{64}$' or p_auth_user_id is null then
    return null;
  end if;

  insert into public.login_limits(scope, subject_hash) values ('competitor', v_account_key), ('network', p_network_hash)
    on conflict do nothing;
  select * into v_account from public.login_limits where scope = 'competitor' and subject_hash = v_account_key for update;
  select * into v_network from public.login_limits where scope = 'network' and subject_hash = p_network_hash for update;

  if (v_account.locked_until is not null and v_account.locked_until > v_now)
     or (v_network.locked_until is not null and v_network.locked_until > v_now) then
    return null;
  end if;

  select * into v_competitor from public.competitors where competitor_number = p_competitor_number;
  if not found or v_competitor.pin_digest <> p_pin_digest then
    update public.login_limits
      set attempts = case when window_started < v_now - interval '15 minutes' then 1 else attempts + 1 end,
          window_started = case when window_started < v_now - interval '15 minutes' then v_now else window_started end,
          locked_until = case when (case when window_started < v_now - interval '15 minutes' then 1 else attempts + 1 end) >= 5
                              then v_now + interval '15 minutes' else null end
      where scope = 'competitor' and subject_hash = v_account_key;
    update public.login_limits
      set attempts = case when window_started < v_now - interval '15 minutes' then 1 else attempts + 1 end,
          window_started = case when window_started < v_now - interval '15 minutes' then v_now else window_started end,
          locked_until = case when (case when window_started < v_now - interval '15 minutes' then 1 else attempts + 1 end) >= 30
                              then v_now + interval '15 minutes' else null end
      where scope = 'network' and subject_hash = p_network_hash;
    return null;
  end if;

  insert into public.competitor_sessions(auth_user_id, competitor_id, pin_version)
    values (p_auth_user_id, v_competitor.id, v_competitor.pin_version)
    on conflict (auth_user_id) do update
      set competitor_id = excluded.competitor_id, pin_version = excluded.pin_version, created_at = v_now;
  update public.login_limits set attempts = 0, window_started = v_now, locked_until = null
    where scope = 'competitor' and subject_hash = v_account_key;
  return v_competitor.id;
end
$$;
revoke all on function public.claim_competitor(text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.claim_competitor(text, text, uuid, text) to service_role;
