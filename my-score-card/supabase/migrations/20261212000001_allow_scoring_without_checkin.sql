-- Check-in tracks attendance; a logged-in competitor may record a result
-- whenever their round is open. Keep result validation and retry behavior.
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

revoke all on function public.submit_score(uuid, text, text, integer, timestamptz)
	from public, anon, authenticated;
grant execute on function public.submit_score(uuid, text, text, integer, timestamptz)
	to authenticated;
