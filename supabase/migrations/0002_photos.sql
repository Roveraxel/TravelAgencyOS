-- Fotografiile circuitelor: publice la citire, încărcate și șterse doar de proprietar.
-- Calea este <agenție>/<fișier>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('trip-photos', 'trip-photos', true, 2097152, '{image/jpeg}');

create function private.owns_photo(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members
    where agency_id::text = split_part(p_name, '/', 1) and user_id = (select auth.uid()) and role = 'owner');
$$;
revoke execute on function private.owns_photo from public, anon;
grant execute on function private.owns_photo to authenticated;

create policy photos_add on storage.objects for insert to authenticated
  with check (bucket_id = 'trip-photos' and private.owns_photo(name));
create policy photos_read on storage.objects for select to authenticated
  using (bucket_id = 'trip-photos' and private.owns_photo(name));
create policy photos_remove on storage.objects for delete to authenticated
  using (bucket_id = 'trip-photos' and private.owns_photo(name));
