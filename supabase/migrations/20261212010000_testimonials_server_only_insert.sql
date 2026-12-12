-- Reviews from the public website now go through the submitReview server
-- action, which checks lengths, limits each visitor to a few reviews an hour
-- and saves with the service key. This migration closes the direct route:
-- anonymous visitors can no longer insert rows through Supabase's public API.
--
-- Not applied automatically. Apply it after the code change is live, because
-- older code still inserts with the visitor's own (anon) client.

DROP POLICY IF EXISTS "Anyone can insert testimonials" ON public.testimonials;

-- Length limits matching the form. NOT VALID keeps any existing rows as they
-- are and checks only new and updated rows.
ALTER TABLE public.testimonials
  DROP CONSTRAINT IF EXISTS testimonials_name_length,
  DROP CONSTRAINT IF EXISTS testimonials_message_length,
  DROP CONSTRAINT IF EXISTS testimonials_batch_length,
  DROP CONSTRAINT IF EXISTS testimonials_achievement_length;

ALTER TABLE public.testimonials
  ADD CONSTRAINT testimonials_name_length CHECK (char_length(name) BETWEEN 2 AND 80) NOT VALID,
  ADD CONSTRAINT testimonials_message_length CHECK (char_length(message) BETWEEN 10 AND 1000) NOT VALID,
  ADD CONSTRAINT testimonials_batch_length CHECK (char_length(batch) BETWEEN 2 AND 60) NOT VALID,
  ADD CONSTRAINT testimonials_achievement_length CHECK (achievement IS NULL OR char_length(achievement) <= 120) NOT VALID;
