-- Organizers can backfill a result without changing the round's open state.
-- A stable client UUID keeps retries from creating duplicate scores or events.
create function public.organizer_record_result(
	p_id uuid, p_competitor_id uuid, p_problem_id text, p_result text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
	v_actor uuid := public.organizer_id();
	v_competitor public.competitors%rowtype;
	v_existing public.score_submissions%rowtype;
	v_round_id text;
	v_round_open boolean;
begin
	if v_actor is null then raise exception 'Organizer access required' using errcode = '42501'; end if;
	if p_id is null or p_competitor_id is null or p_problem_id is null or p_result is null then
		raise exception 'Invalid manual result';
	end if;
	select * into v_existing from public.score_submissions where id = p_id;
	if found then
		if v_existing.competitor_id = p_competitor_id and v_existing.problem_id = p_problem_id then
			return p_id;
		end if;
		raise exception 'Result ID already used';
	end if;
	select * into v_competitor from public.competitors where id = p_competitor_id;
	if not found then raise exception 'Competitor not found'; end if;
	if v_competitor.audience = 'adult' and p_problem_id ~ '^adult-[ABC]-(10|[1-9])$' then
		v_round_id := 'adult-qualification';
	elsif v_competitor.audience = 'adult' and p_problem_id ~ '^finals-[1-3]$' then
		v_round_id := 'finals';
	elsif v_competitor.audience = 'kids' and p_problem_id ~ '^kids-[1-6]$' then
		v_round_id := 'kids';
	else raise exception 'Invalid problem for competitor'; end if;
	if v_round_id = 'adult-qualification' and p_result not in ('top', 'no-send')
		or v_round_id <> 'adult-qualification' and p_result not in ('top', 'zone', 'no-send') then
		raise exception 'Invalid result for round';
	end if;
	if exists (select 1 from public.score_submissions s
		where s.competitor_id = p_competitor_id and s.problem_id = p_problem_id and s.organizer_locked) then
		raise exception 'Result locked by organizer; use dispute resolution';
	end if;
	select open into v_round_open from public.round_state where id = v_round_id;
	if not found then raise exception 'Round not found'; end if;
	insert into public.score_submissions
		(id, competitor_id, problem_id, result, attempts, status, client_created_at)
	values (p_id, p_competitor_id, p_problem_id, p_result, 1, 'verified', now());
	insert into public.organizer_events (action, detail, actor_id)
	values ('manual result', '#' || v_competitor.competitor_number || ' ' || p_problem_id || ': ' || p_result ||
		case when v_round_open then '' else ' (round closed)' end, v_actor);
	return p_id;
end
$$;
revoke all on function public.organizer_record_result(uuid, uuid, text, text)
	from public, anon, authenticated;
grant execute on function public.organizer_record_result(uuid, uuid, text, text)
	to authenticated;
