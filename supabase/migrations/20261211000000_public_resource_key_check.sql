-- =========================================================================
-- Public resource key check
-- /api/resource serves Cloudflare R2 files. A file may be served without
-- login only when a published CMS section or item links to it. Everything
-- else (batch materials, finance receipts, drafts) needs a teacher session,
-- which the route checks itself.
--
-- The CMS stores links as "/api/resource?key=<key>", sometimes with the key
-- URL-encoded, inside jsonb content or link_url, so both forms are matched.
-- strpos is used instead of LIKE so "%" and "_" in a key match literally.
-- =========================================================================

-- Helper: does text t contain the needle as a whole link value? The match must
-- be followed by a quote, "&", ")", whitespace or the end of the text, so a key
-- that is only the start of a public key does not count.
CREATE OR REPLACE FUNCTION public.contains_resource_link(t text, needle text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT t IS NOT NULL AND (
       strpos(t, needle || '"') > 0
    OR strpos(t, needle || '&') > 0
    OR strpos(t, needle || ')') > 0
    OR strpos(t, needle || ' ') > 0
    OR strpos(t, needle || E'\n') > 0
    OR right(t, length(needle)) = needle
  );
$$;

CREATE OR REPLACE FUNCTION public.is_public_resource_key(p_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH needles AS (
    SELECT n
    FROM unnest(ARRAY[
      'key=' || p_key,
      'key=' || replace(replace(replace(p_key, '%', '%25'), '/', '%2F'), ' ', '%20')
    ]) AS n
    WHERE length(coalesce(p_key, '')) BETWEEN 1 AND 512
  )
  SELECT EXISTS (
    SELECT 1
    FROM public.vw_public_site_page_sections s, needles
    WHERE public.contains_resource_link(s.content::text, needles.n)
       OR public.contains_resource_link(s.settings::text, needles.n)
  )
  OR EXISTS (
    SELECT 1
    FROM public.vw_public_site_section_items i, needles
    WHERE public.contains_resource_link(i.link_url, needles.n)
       OR public.contains_resource_link(i.metadata::text, needles.n)
       OR public.contains_resource_link(i.body, needles.n)
  );
$$;

REVOKE ALL ON FUNCTION public.is_public_resource_key(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_public_resource_key(text) TO anon, authenticated;

COMMENT ON FUNCTION public.is_public_resource_key(text) IS
  'True when a published CMS section or item links to /api/resource?key=<p_key>.';
