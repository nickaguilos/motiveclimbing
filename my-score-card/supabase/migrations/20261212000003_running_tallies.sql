-- Provisional adult qualification and kids totals. One latest submission per
-- climber/problem counts; a rejected or invalid latest result scores nothing.
-- Equal point totals share a position. Finals placing remains manual.
create function public.running_qualification_totals()
returns table (
	competitor_id uuid, round_id text, recorded integer, tops integer,
	points numeric, missing_points integer, provisional_place bigint
) language sql stable security definer set search_path = '' as $$
	with latest as (
		select distinct on (s.competitor_id, s.problem_id)
			s.competitor_id, s.problem_id, s.result, s.status
		from public.score_submissions s
		order by s.competitor_id, s.problem_id,
			s.client_created_at desc, s.received_at desc, s.id desc
	), counted as (
		select
			c.id as competitor_id, c.category, c.audience,
			count(l.problem_id) filter (
				where l.status = 'verified' and (
					c.audience = 'adult' and l.result in ('top', 'no-send')
					or c.audience = 'kids' and l.result in ('top', 'zone', 'no-send')
				)
			)::integer as recorded,
			count(l.problem_id) filter (where l.status = 'verified' and l.result = 'top')::integer as tops,
			count(l.problem_id) filter (
				where l.status = 'verified' and l.result = 'top' and p.points is null
			)::integer as missing_points,
			coalesce(sum(p.points) filter (
				where l.status = 'verified' and l.result = 'top'
			), 0) as earned_points
		from public.competitors c
		left join latest l on l.competitor_id = c.id and (
			c.audience = 'adult' and l.problem_id ~ '^adult-[ABC]-(10|[1-9])$'
			or c.audience = 'kids' and l.problem_id ~ '^kids-[1-6]$'
		)
		left join public.problem_points p on p.problem_id = l.problem_id
		where c.competitor_number not in ('111', '311')
			and not exists (
				select 1 from public.organizer_accounts o where o.competitor_id = c.id
			)
		group by c.id, c.category, c.audience
	), totals as (
		select counted.*,
			case when counted.missing_points > 0 then null else counted.earned_points end as total_points
		from counted
	)
	select
		t.competitor_id,
		case when t.audience = 'kids' then 'kids' else 'adult-qualification' end,
		t.recorded, t.tops, t.total_points, t.missing_points,
		case when t.recorded > 0 and t.missing_points = 0 then
			rank() over (
				partition by t.category, t.audience
				order by case when t.recorded > 0 and t.missing_points = 0
					then t.total_points end desc nulls last
			)
		end as provisional_place
	from totals t
$$;
revoke all on function public.running_qualification_totals() from public, anon, authenticated;

-- category_mates supplies the privacy-safe names and limits rows to the
-- caller's category and audience. Kids remain initials-only.
create function public.category_standings()
returns table (
	competitor_number text, display_name text, is_self boolean,
	round_id text, recorded integer, tops integer, points numeric,
	missing_points integer, provisional_place bigint
) language sql stable security definer set search_path = '' as $$
	select m.competitor_number, m.display_name, m.is_self,
		t.round_id, t.recorded, t.tops, t.points, t.missing_points, t.provisional_place
	from public.category_mates() m
	join public.competitors c on c.competitor_number = m.competitor_number
	join public.running_qualification_totals() t on t.competitor_id = c.id
	order by t.provisional_place nulls last, c.competitor_number::bigint
$$;
revoke all on function public.category_standings() from public, anon, authenticated;
grant execute on function public.category_standings() to authenticated;

create function public.organizer_standings()
returns table (
	competitor_id uuid, competitor_number text, full_name text,
	category text, audience text, round_id text, recorded integer,
	tops integer, points numeric, missing_points integer, provisional_place bigint
) language plpgsql stable security definer set search_path = '' as $$
begin
	if public.organizer_id() is null then
		raise exception 'Organizer access required' using errcode = '42501';
	end if;
	return query
	select c.id, c.competitor_number, c.full_name, c.category, c.audience,
		t.round_id, t.recorded, t.tops, t.points, t.missing_points, t.provisional_place
	from public.running_qualification_totals() t
	join public.competitors c on c.id = t.competitor_id
	order by c.audience, c.category, t.provisional_place nulls last, c.competitor_number::bigint;
end
$$;
revoke all on function public.organizer_standings() from public, anon, authenticated;
grant execute on function public.organizer_standings() to authenticated;
