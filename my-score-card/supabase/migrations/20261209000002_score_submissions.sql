-- Keep every submission so retries are idempotent and earlier results remain auditable.
create table public.score_submissions (
	id uuid primary key,
	competitor_id uuid not null references public.competitors(id) on delete cascade,
	problem_id text not null,
	result text not null check (result in ('top', 'zone', 'no-send')),
	attempts integer check (attempts is null or attempts > 0),
	status text not null default 'pending' check (status in ('pending', 'verified')),
	client_created_at timestamptz not null,
	received_at timestamptz not null default now()
);

create index score_submissions_competitor_problem_idx
	on public.score_submissions (competitor_id, problem_id, client_created_at desc, received_at desc);

alter table public.score_submissions enable row level security;
revoke all on public.score_submissions from public, anon, authenticated;

create policy competitor_reads_own_submissions on public.score_submissions
	for select to authenticated
	using (competitor_id = (select public.current_competitor_id()));

grant select (id, competitor_id, problem_id, result, attempts, status, client_created_at, received_at)
	on public.score_submissions to authenticated;

-- The caller supplies a stable UUID for safe retries. All account and result checks run here.
create function public.submit_score(
	p_id uuid,
	p_problem_id text,
	p_result text,
	p_attempts integer,
	p_client_created_at timestamptz
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
	v_competitor public.competitors%rowtype;
	v_existing public.score_submissions%rowtype;
begin
	select * into v_competitor
	from public.competitors
	where id = public.current_competitor_id();

	if not found or not v_competitor.checked_in then
		raise exception 'Competitor must be checked in';
	end if;

	if p_id is null or p_client_created_at is null
		or p_client_created_at > now() + interval '10 minutes'
		or p_client_created_at < now() - interval '30 days'
		or p_attempts is not null and p_attempts < 1 then
		raise exception 'Invalid submission';
	end if;

	if v_competitor.audience = 'adult' then
		if p_problem_id !~ '^adult-[ABC]-(10|[1-9])$'
			or p_result not in ('top', 'no-send') then
			raise exception 'Invalid qualification result';
		end if;
	elsif v_competitor.audience = 'kids' then
		if p_problem_id !~ '^kids-[1-6]$'
			or p_result not in ('top', 'zone', 'no-send') then
			raise exception 'Invalid kids result';
		end if;
	else
		raise exception 'Invalid audience';
	end if;

	select * into v_existing from public.score_submissions where id = p_id;
	if found then
		if v_existing.competitor_id = v_competitor.id
			and v_existing.problem_id = p_problem_id
			and v_existing.result = p_result
			and v_existing.attempts is not distinct from p_attempts then
			return p_id;
		end if;
		raise exception 'Submission ID already used';
	end if;

	insert into public.score_submissions
		(id, competitor_id, problem_id, result, attempts, client_created_at)
	values
		(p_id, v_competitor.id, p_problem_id, p_result, p_attempts, p_client_created_at);
	return p_id;
end
$$;

revoke all on function public.submit_score(uuid, text, text, integer, timestamptz)
	from public, anon, authenticated;
grant execute on function public.submit_score(uuid, text, text, integer, timestamptz)
	to authenticated;
