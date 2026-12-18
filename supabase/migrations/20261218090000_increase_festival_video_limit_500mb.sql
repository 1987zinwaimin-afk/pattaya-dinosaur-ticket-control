-- Increase the private festival video bucket limit to 500 MB.
-- The project-wide Supabase Storage limit must also be at least 500 MB.
-- Keep the bucket private and preserve the existing allowed video MIME types.
update storage.buckets
set file_size_limit = 524288000,
    allowed_mime_types = array['video/mp4','video/webm','video/quicktime']::text[],
    public = false
where id = 'festival-videos';
