-- Each submitted result represents one turn at the wall. A No send may be
-- followed by a later submission after the climber rejoins the line.
create function public.record_one_attempt_per_turn()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
	new.attempts := 1;
	return new;
end
$$;
revoke all on function public.record_one_attempt_per_turn() from public, anon, authenticated;

create trigger record_one_attempt_per_turn
	before insert or update of result, attempts on public.score_submissions
	for each row execute function public.record_one_attempt_per_turn();
