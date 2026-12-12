import "server-only";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";

/**
 * Cache tag for everything the public website reads from the CMS.
 * Every CMS write calls revalidateTag(PUBLIC_CONTENT_TAG) so edits show up
 * on the next visit.
 */
export const PUBLIC_CONTENT_TAG = "public-site-content";

/** Safety net: cached content is refreshed at least this often (seconds). */
export const PUBLIC_CONTENT_REVALIDATE = 3600;

const cacheOptions = {
  tags: [PUBLIC_CONTENT_TAG],
  revalidate: PUBLIC_CONTENT_REVALIDATE,
};

function parseJson(value: unknown) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

/**
 * The cached functions throw on a database error instead of returning an
 * empty value, so a short outage is never stored in the cache. The public
 * wrappers below turn the error back into an empty value.
 */
const loadPageSection = unstable_cache(
  async (pageKey: string, sectionKey: string) => {
    const supabase = createPublicClient();

    const { data: section, error } = await supabase
      .from("vw_public_site_page_sections")
      .select("*")
      .eq("page_key", pageKey)
      .eq("section_key", sectionKey)
      .maybeSingle();

    if (error) throw new Error(`page section ${pageKey}/${sectionKey}: ${error.message}`);
    if (!section) return null;

    const content: any = parseJson(section.content) || {};
    let mediaUrl: string | null = null;

    if (content && content.mediaId) {
      const { data: media, error: mediaError } = await supabase
        .from("vw_public_media_assets")
        .select("secure_url")
        .eq("id", content.mediaId)
        .maybeSingle();
      if (mediaError) throw new Error(`media for ${sectionKey}: ${mediaError.message}`);
      mediaUrl = media?.secure_url ?? null;
    }

    return { ...section, content, mediaUrl };
  },
  ["public-page-section-v1"],
  cacheOptions
);

const loadSectionItems = unstable_cache(
  async (sectionKey: string) => {
    const supabase = createPublicClient();

    const { data: section, error: sectionError } = await supabase
      .from("vw_public_site_page_sections")
      .select("id")
      .eq("section_key", sectionKey)
      .maybeSingle();

    if (sectionError) throw new Error(`section ${sectionKey}: ${sectionError.message}`);
    if (!section) return [];

    const { data: items, error: itemsError } = await supabase
      .from("vw_public_site_section_items")
      .select("*")
      .eq("section_id", section.id)
      .order("sort_order", { ascending: true });

    if (itemsError) throw new Error(`items for ${sectionKey}: ${itemsError.message}`);

    const publishedItems = items ?? [];
    const mediaIds = publishedItems.map((i: any) => i.media_id).filter(Boolean);
    const mediaMap: Record<string, string> = {};

    if (mediaIds.length > 0) {
      const { data: mediaAssets, error: mediaError } = await supabase
        .from("vw_public_media_assets")
        .select("id, secure_url")
        .in("id", mediaIds);
      if (mediaError) throw new Error(`media for ${sectionKey}: ${mediaError.message}`);
      (mediaAssets ?? []).forEach((m: any) => {
        mediaMap[m.id] = m.secure_url;
      });
    }

    return publishedItems.map((item: any) => ({
      ...item,
      metadata: parseJson(item.metadata) || {},
      mediaUrl: item.media_id ? mediaMap[item.media_id] || null : null,
    }));
  },
  ["public-section-items-v1"],
  cacheOptions
);

const loadApprovedTestimonials = unstable_cache(
  async () => {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("testimonials")
      .select("*")
      .eq("is_approved", true)
      .order("created_at", { ascending: false });

    if (error) throw new Error(`testimonials: ${error.message}`);
    return data ?? [];
  },
  ["public-testimonials-v1"],
  cacheOptions
);

export async function getPublicPageSection(pageKey: string, sectionKey: string) {
  try {
    return await loadPageSection(pageKey, sectionKey);
  } catch (error) {
    console.error("Failed to load public page section:", error);
    return null;
  }
}

export async function getPublicSectionItems(sectionKey: string) {
  try {
    return await loadSectionItems(sectionKey);
  } catch (error) {
    console.error("Failed to load public section items:", error);
    return [];
  }
}

export async function getApprovedTestimonials() {
  try {
    return await loadApprovedTestimonials();
  } catch (error) {
    console.error("Failed to fetch public testimonials:", error);
    return [];
  }
}
