import { cache } from "react";
import type { Database } from "../../types/database.types";
import { isTeacherAreaRole } from "../roles";

export type AuthDestination =
  | "UNAUTHENTICATED"
  | "TEACHER_DASHBOARD"
  | "STUDENT_DASHBOARD"
  | "PENDING_APPROVAL"
  | "ACCOUNT_DISABLED"
  | "INVALID_PROFILE";

export interface AuthResolution {
  destination: AuthDestination;
  profile: Database["public"]["Tables"]["profiles"]["Row"] | null;
  studentProfile: Database["public"]["Tables"]["student_profiles"]["Row"] | null;
  user: any | null;
}

/**
 * Returns the signed-in user from the session cookie, verified, or null.
 *
 * getClaims() checks the access token's signature. When the Supabase project
 * signs tokens with an asymmetric JWT signing key it does this locally with
 * cached public keys, so no request goes to Supabase Auth; with the older
 * shared-secret signing it falls back to the same network check as getUser().
 * A revoked or deleted account is still stopped by the profile checks below,
 * which read the database on every request.
 */
async function getVerifiedUser(supabase: any): Promise<{ id: string; email?: string } | null> {
  if (typeof supabase.auth?.getClaims === "function") {
    const { data, error } = await supabase.auth.getClaims();
    const sub = data?.claims?.sub;
    if (error || typeof sub !== "string" || !sub) return null;
    return { id: sub, email: data.claims.email };
  }

  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) return null;
  return data.user;
}

/**
 * Authoritatively resolves the destination page for the currently logged-in user session.
 * Accepts a Supabase client as a parameter, making the logic fully testable.
 */
export async function resolveUserDestination(supabase: any): Promise<AuthResolution> {
  try {
    const user = await getVerifiedUser(supabase);

    if (!user) {
      return {
        destination: "UNAUTHENTICATED",
        profile: null,
        studentProfile: null,
        user: null,
      };
    }

    // 1. Fetch user's role profile
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("auth_user_id", user.id)
      .maybeSingle();

    if (profileError || !profile) {
      console.error("Error fetching user profile:", profileError);
      return {
        destination: "INVALID_PROFILE",
        profile: null,
        studentProfile: null,
        user,
      };
    }

    // 2. Check general account suspension
    if (profile.account_status === "DISABLED" || profile.account_status === "ARCHIVED") {
      return {
        destination: "ACCOUNT_DISABLED",
        profile,
        studentProfile: null,
        user,
      };
    }

    // 3. Resolve destination by role. The main teacher and staff both work in
    // the teacher area; which pages a staff member may open is decided there
    // (src/lib/roles.ts).
    if (isTeacherAreaRole(profile.role)) {
      if (profile.account_status === "ACTIVE") {
        return {
          destination: "TEACHER_DASHBOARD",
          profile,
          studentProfile: null,
          user,
        };
      }
      return {
        destination: "INVALID_PROFILE",
        profile,
        studentProfile: null,
        user,
      };
    }

    if (profile.role === "STUDENT") {
      // Fetch student details profile
      const { data: studentProfile, error: studentError } = await supabase
        .from("student_profiles")
        .select("*")
        .eq("profile_id", profile.id)
        .maybeSingle();

      if (studentError || !studentProfile) {
        console.error("Error fetching student profile details:", studentError);
        return {
          destination: "INVALID_PROFILE",
          profile,
          studentProfile: null,
          user,
        };
      }

      // Check if student has at least one active batch enrollment
      const { count, error: enrollError } = await supabase
        .from("enrollments")
        .select("*", { count: "exact", head: true })
        .eq("student_id", studentProfile.id)
        .eq("status", "ACTIVE");

      if (enrollError) {
        console.error("Error checking student enrollments status:", enrollError);
        return {
          destination: "INVALID_PROFILE",
          profile,
          studentProfile,
          user,
        };
      }

      if (count !== null && count > 0) {
        return {
          destination: "STUDENT_DASHBOARD",
          profile,
          studentProfile,
          user,
        };
      } else {
        return {
          destination: "PENDING_APPROVAL",
          profile,
          studentProfile,
          user,
        };
      }
    }

    return {
      destination: "INVALID_PROFILE",
      profile,
      studentProfile: null,
      user,
    };
  } catch (err) {
    console.error("Critical error in resolveUserDestination:", err);
    return {
      destination: "INVALID_PROFILE",
      profile: null,
      studentProfile: null,
      user: null,
    };
  }
}

/**
 * One resolution per server request. A dashboard request renders the layout,
 * the page and sometimes more server components, and each of them asks for the
 * session; React's cache() makes them share a single set of Supabase calls
 * instead of repeating the auth check and profile reads for every component.
 */
const resolveForCurrentRequest = cache(async (): Promise<AuthResolution> => {
  const supabase = await (await import("./server")).createClient();
  return resolveUserDestination(supabase);
});

export async function resolveAuthenticatedDestination(
  supabaseOverride?: any
): Promise<AuthResolution> {
  if (supabaseOverride) {
    return resolveUserDestination(supabaseOverride);
  }

  return resolveForCurrentRequest();
}

