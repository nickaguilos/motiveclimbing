-- Shared organizer state. The existing organizer_accounts table controls every admin function.
create table public.round_state (
	id text primary key check (id in ('adult-qualification', 'kids', 'finals')),
	name text not null,
	audience text not null check (audience in ('adult', 'kids')),
	open boolean not null,
	updated_at timestamptz not null default now()
);
insert into public.round_state (id, name, audience, open) values
	('adult-qualification', 'Qualification', 'adult', true),
	('kids', 'Kids round', 'kids', true),
	('finals', 'Finals', 'adult', false);

create table public.organizer_events (
	id bigint generated always as identity primary key,
	at timestamptz not null default now(),
	action text not null,
	detail text not null,
	actor_id uuid not null references public.competitors(id)
);

alter table public.round_state enable row level security;
alter table public.organizer_events enable row level security;
revoke all on public.round_state, public.organizer_events from public, anon, authenticated;
create policy competitor_reads_round_state on public.round_state
	for select to authenticated using (true);
grant select (id, name, audience, open) on public.round_state to authenticated;

alter table public.score_submissions drop constraint score_submissions_status_check;
alter table public.score_submissions add constraint score_submissions_status_check
	check (status in ('pending', 'verified', 'rejected'));

create function public.organizer_id()
returns uuid language sql stable security definer set search_path = '' as $$
	select o.competitor_id from public.organizer_accounts o
	where o.competitor_id = public.current_competitor_id()
$$;
revoke all on function public.organizer_id() from public, anon, authenticated;

create function public.organizer_snapshot()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_data jsonb;
begin
	if public.organizer_id() is null then
		raise exception 'Organizer access required' using errcode = '42501';
	end if;
	select pg_catalog.jsonb_build_object(
		'participants', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
			'id', c.id, 'number', c.competitor_number, 'name', c.full_name,
			'category', c.category, 'audience', c.audience, 'checkedIn', c.checked_in
		) order by c.competitor_number) from public.competitors c), '[]'::jsonb),
		'rounds', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
			'id', r.id, 'name', r.name, 'audience', r.audience, 'open', r.open
		) order by r.id) from public.round_state r), '[]'::jsonb),
		'scores', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
			'id', s.id, 'participantId', s.competitor_id, 'problemId', s.problem_id,
			'result', s.result, 'attempts', s.attempts, 'status', s.status,
			'updatedAt', s.client_created_at
		) order by s.client_created_at desc, s.received_at desc)
		from public.score_submissions s), '[]'::jsonb),
		'audit', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
			'id', e.id, 'at', e.at, 'action', e.action, 'detail', e.detail
		) order by e.at desc) from (
			select 'e-' || id::text as id, at, action, detail from public.organizer_events
			union all
			select 'p-' || id::text, changed_at, 'problem points',
				problem_id || ': ' || coalesce(previous_points::text, 'unset') || ' → ' || coalesce(next_points::text, 'unset')
			from public.problem_point_changes
			order by at desc limit 100
		) e), '[]'::jsonb)
	) into v_data;
	return v_data;
end
$$;
revoke all on function public.organizer_snapshot() from public, anon, authenticated;
grant execute on function public.organizer_snapshot() to authenticated;

create function public.organizer_check_in(p_competitor_id uuid, p_checked_in boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := public.organizer_id(); v_number text;
begin
	if v_actor is null then raise exception 'Organizer access required' using errcode = '42501'; end if;
	if p_checked_in is null then raise exception 'Invalid check-in state'; end if;
	update public.competitors set checked_in = p_checked_in
	where id = p_competitor_id and checked_in is distinct from p_checked_in
	returning competitor_number into v_number;
	if not found then raise exception 'Competitor not found or unchanged'; end if;
	insert into public.organizer_events (action, detail, actor_id)
	values ('check-in', '#' || v_number || case when p_checked_in then ' checked in' else ' unchecked' end, v_actor);
end
$$;
revoke all on function public.organizer_check_in(uuid, boolean) from public, anon, authenticated;
grant execute on function public.organizer_check_in(uuid, boolean) to authenticated;

create function public.organizer_set_round(p_round_id text, p_open boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := public.organizer_id();
begin
	if v_actor is null then raise exception 'Organizer access required' using errcode = '42501'; end if;
	if p_open is null then raise exception 'Invalid round state'; end if;
	update public.round_state set open = p_open, updated_at = now()
	where id = p_round_id and open is distinct from p_open;
	if not found then raise exception 'Round not found or unchanged'; end if;
	insert into public.organizer_events (action, detail, actor_id)
	values ('round', p_round_id || case when p_open then ' opened' else ' closed' end, v_actor);
end
$$;
revoke all on function public.organizer_set_round(text, boolean) from public, anon, authenticated;
grant execute on function public.organizer_set_round(text, boolean) to authenticated;

create function public.organizer_review_score(
	p_score_id uuid, p_action text, p_result text default null,
	p_attempts integer default null, p_reason text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
	v_actor uuid := public.organizer_id();
	v_score public.score_submissions%rowtype;
	v_round_id text;
	v_result text;
begin
	if v_actor is null then raise exception 'Organizer access required' using errcode = '42501'; end if;
	select * into v_score from public.score_submissions where id = p_score_id for update;
	if not found then raise exception 'Score not found'; end if;
	if v_score.problem_id ~ '^adult-[ABC]-(10|[1-9])$' then v_round_id := 'adult-qualification';
	elsif v_score.problem_id ~ '^kids-[1-6]$' then v_round_id := 'kids';
	elsif v_score.problem_id ~ '^finals-[1-3]$' then v_round_id := 'finals';
	else raise exception 'Invalid problem'; end if;
	if exists (select 1 from public.score_submissions s
		where s.competitor_id = v_score.competitor_id and s.problem_id = v_score.problem_id
		and (s.client_created_at, s.received_at, s.id) > (v_score.client_created_at, v_score.received_at, v_score.id)) then
		raise exception 'A newer submission exists for this problem';
	end if;
	if p_action = 'verify' then
		if v_score.status <> 'pending' then raise exception 'Only pending scores can be verified'; end if;
		v_result := v_score.result;
	elsif p_action = 'reject' then
		if v_score.status <> 'pending' then raise exception 'Only pending scores can be rejected'; end if;
		update public.score_submissions set status = 'rejected' where id = p_score_id;
		insert into public.organizer_events (action, detail, actor_id)
		values ('rejected', v_score.problem_id || ': ' || v_score.result, v_actor);
		return;
	elsif p_action = 'correct' then
		if p_reason is null or length(pg_catalog.btrim(p_reason)) < 3
			or length(p_reason) > 500 or p_attempts is not null and p_attempts < 1 then
			raise exception 'Correction needs a reason and valid attempts';
		end if;
		v_result := p_result;
	else raise exception 'Invalid review action'; end if;
	if v_round_id = 'adult-qualification' and v_result not in ('top', 'no-send')
		or v_round_id <> 'adult-qualification' and v_result not in ('top', 'zone', 'no-send')
		or v_result is null then raise exception 'Invalid result for round'; end if;
	update public.score_submissions set result = v_result,
		attempts = case when p_action = 'correct' then p_attempts else attempts end,
		status = 'verified' where id = p_score_id;
	insert into public.organizer_events (action, detail, actor_id)
	values (case when p_action = 'correct' then 'corrected' else 'verified' end,
		v_score.problem_id || ': ' || v_score.result || ' → ' || v_result ||
		case when p_action = 'correct' then '. Reason: ' || pg_catalog.btrim(p_reason) else '' end, v_actor);
end
$$;
revoke all on function public.organizer_review_score(uuid, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.organizer_review_score(uuid, text, text, integer, text) to authenticated;

-- Round controls must be enforced by the server. Existing IDs remain retryable after closure.
create or replace function public.submit_score(
	p_id uuid, p_problem_id text, p_result text, p_attempts integer,
	p_client_created_at timestamptz
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
	v_competitor public.competitors%rowtype;
	v_existing public.score_submissions%rowtype;
	v_round_id text;
begin
	select * into v_competitor from public.competitors where id = public.current_competitor_id();
	if not found then raise exception 'Competitor login required'; end if;
	select * into v_existing from public.score_submissions where id = p_id;
	if found then
		if v_existing.competitor_id = v_competitor.id
			and v_existing.problem_id = p_problem_id
			and v_existing.client_created_at = p_client_created_at
			then return p_id; end if;
		raise exception 'Submission ID already used';
	end if;
	if not v_competitor.checked_in then raise exception 'Competitor must be checked in'; end if;
	if p_id is null or p_client_created_at is null
		or p_client_created_at > now() + interval '10 minutes'
		or p_client_created_at < now() - interval '30 days'
		or p_attempts is not null and p_attempts < 1 then
		raise exception 'Invalid submission'; end if;
	if v_competitor.audience = 'adult' and p_problem_id ~ '^adult-[ABC]-(10|[1-9])$'
		then v_round_id := 'adult-qualification';
	elsif v_competitor.audience = 'adult' and p_problem_id ~ '^finals-[1-3]$'
		then v_round_id := 'finals';
	elsif v_competitor.audience = 'kids' and p_problem_id ~ '^kids-[1-6]$'
		then v_round_id := 'kids';
	else raise exception 'Invalid problem for competitor'; end if;
	if v_round_id = 'adult-qualification' and p_result not in ('top', 'no-send')
		or v_round_id <> 'adult-qualification' and p_result not in ('top', 'zone', 'no-send')
		or p_result is null then raise exception 'Invalid result'; end if;
	if not exists (select 1 from public.round_state where id = v_round_id and open)
		then raise exception 'Round is closed'; end if;
	insert into public.score_submissions (id, competitor_id, problem_id, result, attempts, client_created_at)
	values (p_id, v_competitor.id, p_problem_id, p_result, p_attempts, p_client_created_at);
	return p_id;
end
$$;

create function public.organizer_add_walkin(
	p_number text, p_name text, p_category text, p_audience text, p_pin_digest text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := public.organizer_id(); v_id uuid;
begin
	if v_actor is null then raise exception 'Organizer access required' using errcode = '42501'; end if;
	if p_number !~ '^[0-9]{1,12}$' or length(pg_catalog.btrim(p_name)) not between 2 and 100
		or length(pg_catalog.btrim(p_category)) not between 2 and 100
		or p_audience not in ('adult', 'kids') or p_pin_digest !~ '^[0-9a-f]{64}$' then
		raise exception 'Invalid walk-in details';
	end if;
	insert into public.competitors (competitor_number, full_name, category, audience, pin_digest)
	values (p_number, pg_catalog.btrim(p_name), pg_catalog.btrim(p_category), p_audience, p_pin_digest)
	returning id into v_id;
	insert into public.organizer_events (action, detail, actor_id)
	values ('registered', '#' || p_number || ' · ' || pg_catalog.btrim(p_name), v_actor);
	return v_id;
end
$$;
revoke all on function public.organizer_add_walkin(text, text, text, text, text)
	from public, anon, authenticated;
grant execute on function public.organizer_add_walkin(text, text, text, text, text)
	to authenticated;
