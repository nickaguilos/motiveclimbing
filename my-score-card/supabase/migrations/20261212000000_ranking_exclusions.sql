-- Keep organizer and test accounts usable without listing them among climbers.
create or replace function public.category_mates()
returns table (competitor_number text, display_name text, is_self boolean)
language sql stable security definer set search_path = ''
as $$
	with viewer as (
		select id, category, audience
		from public.competitors
		where id = public.current_competitor_id()
	)
	select
		c.competitor_number,
		case when c.audience = 'kids' then (
			select pg_catalog.string_agg(pg_catalog.upper(pg_catalog.left(word, 1)) || '.', ' ' order by ordinal)
			from pg_catalog.regexp_split_to_table(pg_catalog.btrim(c.full_name), '[[:space:]]+')
				with ordinality as initials(word, ordinal)
		) else coalesce(
			nullif(pg_catalog.btrim(c.nickname), ''),
			'Climber #' || c.competitor_number
		) end as display_name,
		c.id = viewer.id as is_self
	from viewer
	join public.competitors c on c.category = viewer.category and c.audience = viewer.audience
	where c.competitor_number not in ('111', '311')
		and not exists (select 1 from public.organizer_accounts o where o.competitor_id = c.id)
	order by c.competitor_number::bigint
$$;
