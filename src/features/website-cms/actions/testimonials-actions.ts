"use server";

import { createClient } from "@/lib/supabase/server";
import { requireTeacher } from "@/lib/auth-guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientIp, rateLimit, RateLimitError } from "@/lib/rate-limit";
import { revalidatePath, revalidateTag } from "next/cache";
import { getApprovedTestimonials, PUBLIC_CONTENT_TAG } from "../lib/public-content";

export interface TestimonialItem {
  id: string;
  name: string;
  role: "Student" | "Parent";
  message: string;
  rating: number;
  image: string;
  batch: string;
  achievement?: string;
  is_approved: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * Public: Get all approved testimonials for displaying on the home page.
 */
export async function getPublicTestimonials(): Promise<TestimonialItem[]> {
  return (await getApprovedTestimonials()) as TestimonialItem[];
}

/**
 * Admin: Get all testimonials (approved, unapproved, etc.).
 * Requires active teacher authentication.
 */
export async function getAllTestimonialsAdmin(): Promise<TestimonialItem[]> {
  await requireTeacher();
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("testimonials")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Failed to fetch admin testimonials:", error);
    return [];
  }

  return data || [];
}

/**
 * Admin: Toggle the visibility/approval of a testimonial.
 * Requires active teacher authentication.
 */
export async function toggleTestimonialApproval(id: string, isApproved: boolean) {
  await requireTeacher();
  const supabase = await createClient();

  const { error } = await supabase
    .from("testimonials")
    .update({ is_approved: isApproved })
    .eq("id", id);

  if (error) {
    console.error("Failed to toggle testimonial approval:", error);
    throw new Error("Failed to update testimonial status");
  }

  revalidateTag(PUBLIC_CONTENT_TAG, { expire: 0 });
  revalidatePath("/", "layout");
  return { success: true };
}

/**
 * Admin: Delete a testimonial.
 * Requires active teacher authentication.
 */
export async function deleteTestimonial(id: string) {
  await requireTeacher();
  const supabase = await createClient();

  const { error } = await supabase
    .from("testimonials")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("Failed to delete testimonial:", error);
    throw new Error("Failed to delete testimonial");
  }

  revalidateTag(PUBLIC_CONTENT_TAG, { expire: 0 });
  revalidatePath("/", "layout");
  return { success: true };
}

/**
 * Public: Submit a review.
 * Saves in database with is_approved: false by default.
 */
const REVIEW_LIMITS = {
  name: { min: 2, max: 80 },
  message: { min: 10, max: 1000 },
  batch: { min: 2, max: 60 },
  achievement: { max: 120 },
};

/** Reviews one visitor may send per hour. */
const REVIEWS_PER_HOUR = 3;

function cleanText(value: unknown) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

/**
 * Public review form. Checks lengths and the rating on the server, allows a
 * few reviews per visitor per hour, and always saves the review unapproved.
 * Returns a message instead of throwing, because Next.js hides the text of
 * thrown errors from the browser in production.
 */
export async function submitReview(payload: {
  name: string;
  role: "Student" | "Parent";
  message: string;
  rating: number;
  batch: string;
  achievement?: string;
}): Promise<{ success: true } | { success: false; message: string }> {
  const name = cleanText(payload?.name);
  const message = typeof payload?.message === "string" ? payload.message.trim() : "";
  const batch = cleanText(payload?.batch);
  const achievement = cleanText(payload?.achievement);
  const role = payload?.role === "Parent" ? "Parent" : payload?.role === "Student" ? "Student" : null;
  const rating = Number(payload?.rating);

  if (name.length < REVIEW_LIMITS.name.min || name.length > REVIEW_LIMITS.name.max) {
    return { success: false, message: `Name should be ${REVIEW_LIMITS.name.min} to ${REVIEW_LIMITS.name.max} characters.` };
  }
  if (message.length < REVIEW_LIMITS.message.min || message.length > REVIEW_LIMITS.message.max) {
    return { success: false, message: `Review should be ${REVIEW_LIMITS.message.min} to ${REVIEW_LIMITS.message.max} characters.` };
  }
  if (batch.length < REVIEW_LIMITS.batch.min || batch.length > REVIEW_LIMITS.batch.max) {
    return { success: false, message: "Please enter your batch, for example HSC 2025." };
  }
  if (achievement.length > REVIEW_LIMITS.achievement.max) {
    return { success: false, message: `Achievement should be at most ${REVIEW_LIMITS.achievement.max} characters.` };
  }
  if (!role) {
    return { success: false, message: "Please choose Student or Parent." };
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return { success: false, message: "Please choose a rating from 1 to 5 stars." };
  }

  try {
    const ip = await getClientIp();
    await rateLimit(`review-submit:${ip}`, REVIEWS_PER_HOUR, 60 * 60);
  } catch (err) {
    if (err instanceof RateLimitError) {
      return { success: false, message: "You've already sent a few reviews. Please try again later." };
    }
    throw err;
  }

  // Saved with the service key so the database can stop accepting reviews
  // sent straight to its public API (see the testimonials migration).
  const admin = createAdminClient();
  const { error } = await admin.from("testimonials").insert({
    name,
    role,
    message,
    rating,
    batch,
    achievement: achievement || null,
    is_approved: false, // Always moderated by a teacher
  });

  if (error) {
    console.error("Failed to submit review:", error);
    return { success: false, message: "Your review couldn't be sent. Please try again." };
  }

  return { success: true };
}
