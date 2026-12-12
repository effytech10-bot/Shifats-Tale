"use server";

import { createClient } from "@/lib/supabase/server";
import { requireTeacher } from "@/lib/auth-guards";
import { revalidatePath, revalidateTag } from "next/cache";
import {
  getPublicPageSection,
  getPublicSectionItems,
  PUBLIC_CONTENT_TAG,
} from "../lib/public-content";
import { SitePageSection } from "../types/cms-types";

/**
 * Public: Get a specific page section by its key and the page key.
 * This resolves the secure_url if a media_id is provided in the content JSON.
 */
export async function getPageSection(pageKey: string, sectionKey: string) {
  return getPublicPageSection(pageKey, sectionKey);
}

/**
 * Teacher: Update a specific page section's content.
 */
export async function updatePageSection(
  pageKey: string, 
  sectionKey: string, 
  payload: {
    eyebrow?: string;
    title?: string;
    subtitle?: string;
    description?: string;
    status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
    content: Record<string, any>;
  }
) {
  const { profile } = await requireTeacher();
  const supabase = await createClient();

  // First find the page ID
  let { data: page, error: pageError } = await supabase
    .from("site_pages")
    .select("id")
    .eq("page_key", pageKey)
    .single();

  if (pageError && pageError.code === "PGRST116") {
    // If not found, create the page automatically
    const { data: newPage, error: insertError } = await supabase
      .from("site_pages")
      .insert({ page_key: pageKey, name: pageKey, slug: pageKey.toLowerCase(), status: "PUBLISHED" } as any)
      .select("id")
      .single();
      
    if (insertError) {
      throw new Error("Failed to auto-create page: " + insertError.message);
    }
    page = newPage;
  } else if (pageError || !page) {
    throw new Error("Page not found");
  }

  const { data: existingSection } = await supabase
    .from("site_page_sections")
    .select("id")
    .eq("page_id", page.id)
    .eq("section_key", sectionKey)
    .maybeSingle();

  let error;

  if (existingSection) {
    const res = await supabase
      .from("site_page_sections")
      .update({
        eyebrow: payload.eyebrow || null,
        title: payload.title || null,
        subtitle: payload.subtitle || null,
        description: payload.description || null,
        status: payload.status,
        content: payload.content,
        updated_by: profile.id,
      })
      .eq("id", existingSection.id);
    error = res.error;
  } else {
    const res = await supabase
      .from("site_page_sections")
      .insert({
        page_id: page.id,
        section_key: sectionKey,
        component_key: sectionKey, // Add component_key to satisfy NOT NULL constraint
        eyebrow: payload.eyebrow || null,
        title: payload.title || null,
        subtitle: payload.subtitle || null,
        description: payload.description || null,
        status: payload.status,
        content: payload.content,
        updated_by: profile.id,
      });
    error = res.error;
  }

  if (error) {
    console.error("Failed to update page section:", error);
    throw new Error("Failed to update section content");
  }

  // Clear cache so public pages immediately show updates
  revalidateTag(PUBLIC_CONTENT_TAG, { expire: 0 });
  revalidatePath("/", "layout");

  return { success: true };
}

/**
 * Public: Get all items for a specific section.
 * Automatically resolves media URLs if media_id is present.
 */
export async function getSectionItems(sectionKey: string) {
  return getPublicSectionItems(sectionKey);
}

/**
 * Teacher: Upsert a section item.
 */
export async function upsertSectionItem(
  sectionKey: string,
  payload: {
    id?: string;
    title: string;
    subtitle?: string;
    body?: string;
    media_id?: string | null;
    metadata?: Record<string, any>;
    sort_order?: number;
    status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  }
) {
  const { profile } = await requireTeacher();
  const supabase = await createClient();

  // 1. Get the section ID
  let { data: section } = await supabase
    .from("site_page_sections")
    .select("id")
    .eq("section_key", sectionKey)
    .maybeSingle();

  if (!section) {
    // Determine parent page key based on sectionKey or default
    const pageKey = sectionKey.startsWith("MATERIALS") ? "MATERIALS" : sectionKey.split("_")[0];
    
    let { data: page } = await supabase
      .from("site_pages")
      .select("id")
      .eq("page_key", pageKey)
      .maybeSingle();

    if (!page) {
      const { data: newPage, error: pageErr } = await supabase
        .from("site_pages")
        .insert({ page_key: pageKey, name: pageKey, slug: pageKey.toLowerCase(), status: "PUBLISHED" } as any)
        .select("id")
        .single();
      if (pageErr) throw new Error("Failed to auto-create page: " + pageErr.message);
      page = newPage;
    }

    const { data: newSection, error: secErr } = await supabase
      .from("site_page_sections")
      .insert({
        page_id: page.id,
        section_key: sectionKey,
        component_key: sectionKey,
        status: "PUBLISHED",
        content: {},
        updated_by: profile.id,
      })
      .select("id")
      .single();

    if (secErr || !newSection) {
      throw new Error("Failed to auto-create section: " + (secErr?.message || "Unknown error"));
    }
    section = newSection;
  }

  const itemData = {
    section_id: section.id,
    title: payload.title,
    subtitle: payload.subtitle || null,
    body: payload.body || null,
    media_id: payload.media_id || null,
    metadata: payload.metadata || {},
    sort_order: payload.sort_order || 0,
    status: payload.status,
    updated_by: profile.id,
  };

  let savedId = payload.id;

  if (payload.id) {
    // Update
    const { error } = await supabase
      .from("site_section_items")
      .update(itemData)
      .eq("id", payload.id)
      .eq("section_id", section.id);
      
    if (error) throw new Error("Failed to update item");
  } else {
    // Insert
    const { data, error } = await supabase
      .from("site_section_items")
      .insert({
        ...itemData,
        created_by: profile.id,
      })
      .select("id")
      .single();
      
    if (error) throw new Error("Failed to create item");
    savedId = data.id;
  }

  // Clear cache so public pages immediately show updates
  revalidateTag(PUBLIC_CONTENT_TAG, { expire: 0 });
  revalidatePath("/", "layout");

  return { success: true, id: savedId };
}

/**
 * Teacher: Delete a section item.
 */
export async function deleteSectionItem(itemId: string) {
  await requireTeacher();
  const supabase = await createClient();

  const { error } = await supabase
    .from("site_section_items")
    .delete()
    .eq("id", itemId);

  if (error) {
    console.error("Failed to delete section item:", error);
    throw new Error("Failed to delete item");
  }

  // Clear cache so public pages immediately show updates
  revalidateTag(PUBLIC_CONTENT_TAG, { expire: 0 });
  revalidatePath("/", "layout");

  return { success: true };
}

