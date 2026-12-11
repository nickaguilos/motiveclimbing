-- Keep the existing status value for older cached clients. It now means the
-- server accepted a self-reported result, not that an organizer approved it.
alter table public.score_submissions add column organizer_locked boolean not null default false;
grant select (organizer_locked) on public.score_submissions to authenticated;
update public.score_submissions set status = 'verified' where status = 'pending';
alter table public.score_submissions alter column status set default 'verified';

-- A settled dispute cannot be undone by another competitor submission.
create function public.block_submission_after_dispute()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
	if exists (select 1 from public.score_submissions s
		where s.competitor_id = new.competitor_id and s.problem_id = new.problem_id
		and s.organizer_locked) then
		raise exception 'Result locked by organizer';
	end if;
	return new;
end
$$;
revoke all on function public.block_submission_after_dispute() from public, anon, authenticated;
create trigger block_submission_after_dispute
	before insert on public.score_submissions
	for each row execute function public.block_submission_after_dispute();

-- Organizers can resolve a disputed result after it has counted. A reason is
-- required for both corrections and rejections, and every change is audited.
create or replace function public.organizer_review_score(
	p_score_id uuid, p_action text, p_result text default null,
	p_attempts integer default null, p_reason text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
	v_actor uuid := public.organizer_id();
	v_score public.score_submissions%rowtype;
	v_round_id text;
	v_result text;
	v_number text;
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
	select competitor_number into v_number from public.competitors where id = v_score.competitor_id;
	if p_action = 'verify' then
		if v_score.status <> 'pending' then raise exception 'Only pending scores can be verified'; end if;
		v_result := v_score.result;
	elsif p_action = 'reject' then
		if v_score.status = 'rejected' then raise exception 'Score already rejected'; end if;
		if p_reason is null or length(pg_catalog.btrim(p_reason)) < 3 or length(p_reason) > 500 then
			raise exception 'Rejection needs a reason';
		end if;
		update public.score_submissions set status = 'rejected', organizer_locked = true where id = p_score_id;
		insert into public.organizer_events (action, detail, actor_id)
		values ('rejected', '#' || v_number || ' ' || v_score.problem_id || ': ' || v_score.result ||
			'. Reason: ' || pg_catalog.btrim(p_reason), v_actor);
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
		status = 'verified',
		organizer_locked = case when p_action = 'correct' then true else organizer_locked end
	where id = p_score_id;
	insert into public.organizer_events (action, detail, actor_id)
	values (case when p_action = 'correct' then 'corrected' else 'verified' end,
		'#' || v_number || ' ' || v_score.problem_id || ': ' || v_score.result || ' → ' || v_result ||
		case when p_action = 'correct' then '. Reason: ' || pg_catalog.btrim(p_reason) else '' end, v_actor);
end
$$;
