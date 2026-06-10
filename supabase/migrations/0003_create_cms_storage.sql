-- Supabase Storage bucket for the custom admin CMS image uploads.
--
-- Public read so the storefront can render images directly via the bucket's
-- `getPublicUrl` URL. Writes are restricted to the service role (server-only
-- via `lib/cms/store.ts:saveUploadBytes`).
--
-- Run manually via Supabase Studio if the SQL editor cannot create buckets:
--   Storage → New bucket → Name: cms-uploads · Public: yes · File size limit: 5 MB

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'cms-uploads',
  'cms-uploads',
  true,
  5 * 1024 * 1024,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- Public-read policy. The server-only service role bypasses RLS already, so
-- this policy only affects anon / authenticated browsers.
do $$ begin
  create policy "cms-uploads public read"
    on storage.objects
    for select
    using (bucket_id = 'cms-uploads');
exception
  when duplicate_object then null;
end $$;
