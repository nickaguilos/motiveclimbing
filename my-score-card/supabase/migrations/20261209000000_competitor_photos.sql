-- Photos are private and scoped to the competitor's active PIN session.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('competitor-photos', 'competitor-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

create policy competitor_photo_reads_self on storage.objects
	for select to authenticated
	using (bucket_id = 'competitor-photos' and name = (select public.current_competitor_id())::text || '/profile.jpg');

create policy competitor_photo_inserts_self on storage.objects
	for insert to authenticated
	with check (bucket_id = 'competitor-photos' and name = (select public.current_competitor_id())::text || '/profile.jpg');

create policy competitor_photo_updates_self on storage.objects
	for update to authenticated
	using (bucket_id = 'competitor-photos' and name = (select public.current_competitor_id())::text || '/profile.jpg')
	with check (bucket_id = 'competitor-photos' and name = (select public.current_competitor_id())::text || '/profile.jpg');
