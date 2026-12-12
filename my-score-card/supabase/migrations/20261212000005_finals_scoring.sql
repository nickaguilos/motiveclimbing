-- Finals start at zero: each problem earns 25 for Top, 10 for Zone only,
-- or 0 for No send. The best verified mark survives a later failed turn.
-- A latest organizer-settled result overrides earlier marks on that problem.
create function public.running_finals_totals()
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
			case when l.organizer_locked then
				case when l.status = 'verified' then l.result end
				when b.mark = 3 then 'top'
				when b.mark = 2 then 'zone'
				when b.mark = 1 then 'no-send'
			end as result,
			case when l.organizer_locked then
				case when l.status = 'verified' and l.result = 'top' then b.recorded_tries end
				else b.first_top end as top_tries,
			case when l.organizer_locked then
				case when l.status = 'verified' and l.result in ('top', 'zone') then b.recorded_tries end
				else b.first_zone end as zone_tries
		from public.competitors c cross join problems p
		left join latest l on l.competitor_id = c.id and l.problem_id = p.problem_id
		left join best b on b.competitor_id = c.id and b.problem_id = p.problem_id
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
revoke all on function public.running_finals_totals() from public, anon, authenticated;

create function public.category_finals_standings()
returns table (
	competitor_number text, display_name text, is_self boolean,
	recorded integer, tops integer, zones integer, finals_points integer,
	qualification_points numeric, top_tries integer, zone_tries integer,
	provisional_place bigint
) language sql stable security definer set search_path = '' as $$
	select m.competitor_number, m.display_name, m.is_self,
		f.recorded, f.tops, f.zones, f.finals_points,
		f.qualification_points, f.top_tries, f.zone_tries, f.provisional_place
	from public.category_mates() m
	join public.competitors c on c.competitor_number = m.competitor_number and c.audience = 'adult'
	join public.running_finals_totals() f on f.competitor_id = c.id
	order by f.provisional_place nulls last, c.competitor_number::bigint
$$;
revoke all on function public.category_finals_standings() from public, anon, authenticated;
grant execute on function public.category_finals_standings() to authenticated;

create function public.organizer_finals_standings()
returns table (
	competitor_id uuid, competitor_number text, full_name text,
	category text, recorded integer, tops integer, zones integer,
	finals_points integer, qualification_points numeric,
	top_tries integer, zone_tries integer, provisional_place bigint
) language plpgsql stable security definer set search_path = '' as $$
begin
	if public.organizer_id() is null then
		raise exception 'Organizer access required' using errcode = '42501';
	end if;
	return query
	select c.id, c.competitor_number, c.full_name, c.category,
		f.recorded, f.tops, f.zones, f.finals_points, f.qualification_points,
		f.top_tries, f.zone_tries, f.provisional_place
	from public.running_finals_totals() f
	join public.competitors c on c.id = f.competitor_id
	order by c.category, f.provisional_place nulls last, c.competitor_number::bigint;
end
$$;
revoke all on function public.organizer_finals_standings() from public, anon, authenticated;
grant execute on function public.organizer_finals_standings() to authenticated;
