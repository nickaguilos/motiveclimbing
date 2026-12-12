-- Organizer-entered Finals marks replace the calculated mark for one problem.
-- Submissions stay in the log, and removing an override restores their best mark.
create table public.finals_manual_marks (
	competitor_id uuid not null references public.competitors(id) on delete cascade,
	problem_id text not null check (problem_id in ('finals-1', 'finals-2', 'finals-3')),
	result text not null check (result in ('top', 'zone', 'no-send')),
	top_tries integer,
	zone_tries integer,
	updated_at timestamptz not null default now(),
	actor_id uuid not null references public.competitors(id),
	primary key (competitor_id, problem_id),
	check (
		result = 'top' and top_tries is not null and zone_tries is not null and top_tries >= 1 and zone_tries between 1 and top_tries
		or result = 'zone' and top_tries is null and zone_tries is not null and zone_tries >= 1
		or result = 'no-send' and top_tries is null and zone_tries is null
	)
);
alter table public.finals_manual_marks enable row level security;
revoke all on public.finals_manual_marks from public, anon, authenticated;

create function public.organizer_save_finals_marks(p_competitor_id uuid, p_scores jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
	v_actor uuid := public.organizer_id();
	v_competitor public.competitors%rowtype;
	v_item jsonb;
	v_existing public.finals_manual_marks%rowtype;
	v_has_existing boolean;
	v_seen text[] := array[]::text[];
	v_problem text;
	v_result text;
	v_top integer;
	v_zone integer;
begin
	if v_actor is null then raise exception 'Organizer access required' using errcode = '42501'; end if;
	select * into v_competitor from public.competitors where id = p_competitor_id;
	if not found or v_competitor.audience <> 'adult' or v_competitor.competitor_number in ('111', '311')
		or exists (select 1 from public.organizer_accounts o where o.competitor_id = p_competitor_id) then
		raise exception 'Invalid Finals competitor';
	end if;
	if pg_catalog.jsonb_typeof(p_scores) is distinct from 'array' then
		raise exception 'Enter all three Finals problems';
	end if;
	if pg_catalog.jsonb_array_length(p_scores) <> 3 then
		raise exception 'Enter all three Finals problems';
	end if;
	for v_item in select value from pg_catalog.jsonb_array_elements(p_scores) loop
		v_problem := v_item->>'problemId';
		if v_problem not in ('finals-1', 'finals-2', 'finals-3') or v_problem = any(v_seen) or v_problem is null then
			raise exception 'Invalid or duplicate Finals problem';
		end if;
		v_seen := pg_catalog.array_append(v_seen, v_problem);
		v_result := v_item->>'result';
		v_top := (v_item->>'topTries')::integer;
		v_zone := (v_item->>'zoneTries')::integer;
		if not pg_catalog.coalesce((
			v_result is null and v_top is null and v_zone is null
			or v_result = 'top' and v_top is not null and v_zone is not null and v_top >= 1 and v_zone between 1 and v_top
			or v_result = 'zone' and v_top is null and v_zone is not null and v_zone >= 1
			or v_result = 'no-send' and v_top is null and v_zone is null
		), false) then raise exception 'Invalid Finals result or attempts'; end if;
		select * into v_existing from public.finals_manual_marks
		where competitor_id = p_competitor_id and problem_id = v_problem for update;
		v_has_existing := found;
		if v_result is null then
			if v_has_existing then
				delete from public.finals_manual_marks where competitor_id = p_competitor_id and problem_id = v_problem;
				insert into public.organizer_events (action, detail, actor_id)
				values ('Finals score cleared', '#' || v_competitor.competitor_number || ' ' || v_problem || ': override removed', v_actor);
			end if;
		elsif not v_has_existing or v_existing.result is distinct from v_result
			or v_existing.top_tries is distinct from v_top or v_existing.zone_tries is distinct from v_zone then
			insert into public.finals_manual_marks
				(competitor_id, problem_id, result, top_tries, zone_tries, actor_id)
			values (p_competitor_id, v_problem, v_result, v_top, v_zone, v_actor)
			on conflict (competitor_id, problem_id) do update set
				result = excluded.result, top_tries = excluded.top_tries,
				zone_tries = excluded.zone_tries, updated_at = now(), actor_id = excluded.actor_id;
			insert into public.organizer_events (action, detail, actor_id)
			values ('Finals score', '#' || v_competitor.competitor_number || ' ' || v_problem || ': ' ||
				coalesce(v_existing.result, 'unrecorded') || ' → ' || v_result ||
				' (Top tries ' || coalesce(v_top::text, '—') || ', Zone tries ' || coalesce(v_zone::text, '—') || ')', v_actor);
		end if;
	end loop;
end
$$;
revoke all on function public.organizer_save_finals_marks(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.organizer_save_finals_marks(uuid, jsonb) to authenticated;

create function public.organizer_finals_marks()
returns table (competitor_id uuid, problem_id text, result text, top_tries integer, zone_tries integer)
language plpgsql stable security definer set search_path = '' as $$
begin
	if public.organizer_id() is null then raise exception 'Organizer access required' using errcode = '42501'; end if;
	return query select m.competitor_id, m.problem_id, m.result, m.top_tries, m.zone_tries
		from public.finals_manual_marks m order by m.competitor_id, m.problem_id;
end
$$;
revoke all on function public.organizer_finals_marks() from public, anon, authenticated;
grant execute on function public.organizer_finals_marks() to authenticated;

create function public.my_finals_marks()
returns table (competitor_id uuid, problem_id text, result text, top_tries integer, zone_tries integer)
language sql stable security definer set search_path = '' as $$
	select m.competitor_id, m.problem_id, m.result, m.top_tries, m.zone_tries
	from public.finals_manual_marks m
	where m.competitor_id = public.current_competitor_id()
	order by m.problem_id
$$;
revoke all on function public.my_finals_marks() from public, anon, authenticated;
grant execute on function public.my_finals_marks() to authenticated;

-- A manual override is settled until the organizer removes it.
create or replace function public.block_submission_after_dispute()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
	if exists (select 1 from public.score_submissions s
		where s.competitor_id = new.competitor_id and s.problem_id = new.problem_id
		and s.organizer_locked)
		or exists (select 1 from public.finals_manual_marks m
			where m.competitor_id = new.competitor_id and m.problem_id = new.problem_id) then
		raise exception 'Result locked by organizer';
	end if;
	return new;
end
$$;

-- The manual mark takes precedence over the best recorded turn.
create or replace function public.running_finals_totals()
returns table (
	competitor_id uuid, recorded integer, tops integer, zones integer,
	finals_points integer, qualification_points numeric,
	top_tries integer, zone_tries integer, provisional_place bigint
) language sql stable security definer set search_path = '' as $$
	with latest as (
		select distinct on (s.competitor_id, s.problem_id)
			s.competitor_id, s.problem_id, s.result, s.status, s.organizer_locked
		from public.score_submissions s
		where s.problem_id ~ '^finals-[1-3]$'
		order by s.competitor_id, s.problem_id,
			s.client_created_at desc, s.received_at desc, s.id desc
	), verified as (
		select s.competitor_id, s.problem_id, s.result,
			row_number() over (
				partition by s.competitor_id, s.problem_id
				order by s.client_created_at, s.received_at, s.id
			)::integer as try_number
		from public.score_submissions s
		where s.problem_id ~ '^finals-[1-3]$' and s.status = 'verified'
	), best as (
		select v.competitor_id, v.problem_id,
			max(case v.result when 'top' then 3 when 'zone' then 2 else 1 end) as mark,
			min(v.try_number) filter (where v.result = 'top') as first_top,
			min(v.try_number) filter (where v.result in ('top', 'zone')) as first_zone,
			max(v.try_number) as recorded_tries
		from verified v group by v.competitor_id, v.problem_id
	), problems as (
		select problem_id from (values ('finals-1'), ('finals-2'), ('finals-3')) p(problem_id)
	), marks as (
		select c.id as competitor_id, p.problem_id,
			case when o.competitor_id is not null then o.result
				when l.organizer_locked then
				case when l.status = 'verified' then l.result end
				when b.mark = 3 then 'top'
				when b.mark = 2 then 'zone'
				when b.mark = 1 then 'no-send'
			end as result,
			case when o.competitor_id is not null then o.top_tries
				when l.organizer_locked then
				case when l.status = 'verified' and l.result = 'top' then b.recorded_tries end
				else b.first_top end as top_tries,
			case when o.competitor_id is not null then o.zone_tries
				when l.organizer_locked then
				case when l.status = 'verified' and l.result in ('top', 'zone') then b.recorded_tries end
				else b.first_zone end as zone_tries
		from public.competitors c cross join problems p
		left join latest l on l.competitor_id = c.id and l.problem_id = p.problem_id
		left join best b on b.competitor_id = c.id and b.problem_id = p.problem_id
		left join public.finals_manual_marks o on o.competitor_id = c.id and o.problem_id = p.problem_id
		where c.audience = 'adult' and c.competitor_number not in ('111', '311')
			and not exists (
				select 1 from public.organizer_accounts o where o.competitor_id = c.id
			)
	), totals as (
		select c.id as competitor_id, c.category,
			count(*) filter (where m.result is not null)::integer as recorded,
			count(*) filter (where m.result = 'top')::integer as tops,
			count(*) filter (where m.result = 'zone')::integer as zones,
			coalesce(sum(case m.result when 'top' then 25 when 'zone' then 10 else 0 end), 0)::integer as finals_points,
			q.points as qualification_points,
			coalesce(sum(m.top_tries), 0)::integer as top_tries,
			coalesce(sum(m.zone_tries), 0)::integer as zone_tries
		from public.competitors c
		join marks m on m.competitor_id = c.id
		join public.running_qualification_totals() q on q.competitor_id = c.id
		group by c.id, c.category, q.points
	)
	select t.competitor_id, t.recorded, t.tops, t.zones,
		t.finals_points, t.qualification_points, t.top_tries, t.zone_tries,
		case when t.recorded > 0 and t.qualification_points is not null then
			rank() over (
				partition by t.category
				order by
					case when t.recorded > 0 and t.qualification_points is not null then t.finals_points end desc nulls last,
					t.qualification_points desc nulls last,
					t.top_tries asc, t.zone_tries asc
			)
		end as provisional_place
	from totals t
$$;
