-- Adult placements are split by division and gender. Only organizers may
-- change an existing competitor's category through the app.
create function public.organizer_set_category(p_competitor_id uuid, p_category text)
returns void language plpgsql security definer set search_path = '' as $$
declare
	v_actor uuid := public.organizer_id();
	v_number text;
	v_previous text;
	v_audience text;
begin
	if v_actor is null then raise exception 'Organizer access required' using errcode = '42501'; end if;
	if p_category is null or p_category not in (
		'Adult - Novice - Male', 'Adult - Novice - Female',
		'Adult - Masters - Male', 'Adult - Masters - Female'
	) then raise exception 'Invalid adult category'; end if;
	select competitor_number, category, audience into v_number, v_previous, v_audience
	from public.competitors where id = p_competitor_id for update;
	if not found then raise exception 'Competitor not found'; end if;
	if v_audience <> 'adult' or v_number in ('111', '311') or exists (
		select 1 from public.organizer_accounts where competitor_id = p_competitor_id
	) then raise exception 'Cannot change this account category'; end if;
	if v_previous = p_category then return; end if;
	update public.competitors set category = p_category where id = p_competitor_id;
	insert into public.organizer_events (action, detail, actor_id)
	values ('category', '#' || v_number || ': ' || v_previous || ' → ' || p_category, v_actor);
end
$$;
revoke all on function public.organizer_set_category(uuid, text) from public, anon, authenticated;
grant execute on function public.organizer_set_category(uuid, text) to authenticated;
