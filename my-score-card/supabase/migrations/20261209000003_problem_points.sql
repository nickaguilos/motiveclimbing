-- The existing #111 test organizer is the only account allowed to edit problem points.
create table public.organizer_accounts (
	competitor_id uuid primary key references public.competitors(id) on delete cascade
);

insert into public.organizer_accounts (competitor_id)
select id from public.competitors where competitor_number = '111';

do $$
begin
	if not exists (select 1 from public.organizer_accounts) then
		raise exception 'Test organizer #111 must exist before applying this migration';
	end if;
end
$$;

create table public.problem_points (
	problem_id text primary key,
	round_id text not null check (round_id in ('adult-qualification', 'kids', 'finals')),
	points numeric not null check (points >= 0),
	updated_at timestamptz not null default now(),
	updated_by uuid not null references public.competitors(id)
);

create table public.problem_point_changes (
	id bigint generated always as identity primary key,
	problem_id text not null,
	previous_points numeric,
	next_points numeric,
	changed_at timestamptz not null default now(),
	changed_by uuid not null references public.competitors(id)
);

alter table public.organizer_accounts enable row level security;
alter table public.problem_points enable row level security;
alter table public.problem_point_changes enable row level security;
revoke all on public.organizer_accounts, public.problem_points, public.problem_point_changes
	from public, anon, authenticated;

create function public.read_problem_points()
returns table (problem_id text, points numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
	if not exists (
		select 1 from public.organizer_accounts
		where competitor_id = public.current_competitor_id()
	) then
		raise exception 'Organizer access required' using errcode = '42501';
	end if;

	return query
	select p.problem_id, p.points
	from public.problem_points p
	order by p.problem_id;
end
$$;

create function public.save_problem_points(p_round_id text, p_points jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
	v_organizer_id uuid;
	v_problem_id text;
	v_value jsonb;
	v_points numeric;
	v_previous_points numeric;
	v_next_points numeric;
	v_count integer := 0;
begin
	select competitor_id into v_organizer_id
	from public.organizer_accounts
	where competitor_id = public.current_competitor_id();
	if not found then
		raise exception 'Organizer access required' using errcode = '42501';
	end if;

	if p_round_id is null or p_round_id not in ('adult-qualification', 'kids', 'finals')
		or p_points is null or jsonb_typeof(p_points) <> 'object' then
		raise exception 'Invalid points request';
	end if;

	for v_problem_id, v_value in
		select key, value from jsonb_each(p_points)
	loop
		if not (
			p_round_id = 'adult-qualification' and v_problem_id ~ '^adult-[ABC]-(10|[1-9])$'
			or p_round_id = 'kids' and v_problem_id ~ '^kids-[1-6]$'
			or p_round_id = 'finals' and v_problem_id ~ '^finals-[1-3]$'
		) then
			raise exception 'Invalid problem for round';
		end if;
		select points into v_previous_points
		from public.problem_points where problem_id = v_problem_id;
		if not found then v_previous_points := null; end if;

		if jsonb_typeof(v_value) = 'null' then
			v_next_points := null;
			delete from public.problem_points where problem_id = v_problem_id;
		elsif jsonb_typeof(v_value) = 'number' then
			v_points := v_value::text::numeric;
			if v_points < 0 then
				raise exception 'Points cannot be negative';
			end if;
			insert into public.problem_points
				(problem_id, round_id, points, updated_at, updated_by)
			values
				(v_problem_id, p_round_id, v_points, now(), v_organizer_id)
			on conflict (problem_id) do update
				set round_id = excluded.round_id,
					points = excluded.points,
					updated_at = excluded.updated_at,
					updated_by = excluded.updated_by;
			v_next_points := v_points;
		else
			raise exception 'Points must be a number or null';
		end if;
		if v_previous_points is distinct from v_next_points then
			insert into public.problem_point_changes
				(problem_id, previous_points, next_points, changed_by)
			values
				(v_problem_id, v_previous_points, v_next_points, v_organizer_id);
		end if;
		v_count := v_count + 1;
	end loop;
	return v_count;
end
$$;

revoke all on function public.read_problem_points() from public, anon, authenticated;
revoke all on function public.save_problem_points(text, jsonb) from public, anon, authenticated;
grant execute on function public.read_problem_points() to authenticated;
grant execute on function public.save_problem_points(text, jsonb) to authenticated;
