"use server";

import { createClient } from "@/lib/supabase/server";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { passwordChangeSchema } from "@/lib/validations/profiles";
import { createAuditLog } from "@/lib/audit";

/**
 * Changes the current user's password securely using Supabase Auth.
 */
export async function changePasswordAction(rawInput: any) {
  try {
    const { profile } = await resolveAuthenticatedDestination();
    if (!profile) {
      return { success: false, message: "Unauthorized" };
    }

    const validated = passwordChangeSchema.safeParse(rawInput);
    if (!validated.success) {
      return { success: false, errors: validated.error.flatten().fieldErrors };
    }

    const { currentPassword, newPassword } = validated.data;
    const supabase = await createClient();

    // Verify current password by attempting a silent sign-in
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: profile.email,
      password: currentPassword,
    });

    if (verifyError) {
      return { success: false, message: "Invalid current password. Please try again." };
    }

    // Update password
    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (updateError) {
      return { success: false, message: `Failed to update password: ${updateError.message}` };
    }

    // Audit log
    await createAuditLog({
      actorProfileId: profile.id,
      action: "USER_PASSWORD_CHANGED",
      entityType: "profiles",
      entityId: profile.id,
    });

    return { success: true };
  } catch (err: any) {
    return { success: false, message: err.message || "Internal server error" };
  }
}

/**
 * Logs out the current user session or all sessions globally.
 */
export async function logoutAction(scope: "current" | "all" = "current") {
  try {
    const supabase = await createClient();
    
    // Log audit log before sign out if we have session info
    const { profile } = await resolveAuthenticatedDestination();
    if (profile) {
      await createAuditLog({
        actorProfileId: profile.id,
        action: scope === "all" ? "USER_LOGGED_OUT_GLOBAL" : "USER_LOGGED_OUT",
        entityType: "profiles",
        entityId: profile.id,
      });
    }

    const { error } = await supabase.auth.signOut({
      scope: scope === "all" ? "global" : "local",
    });

    if (error) {
      return { success: false, message: `Logout failed: ${error.message}` };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, message: err.message || "Internal server error" };
  }
}

import { createAdminClient } from "@/lib/supabase/admin";

/** How long after sign-up the code can be read without a session (for the email confirmation case). */
const NEW_ACCOUNT_WINDOW_MS = 15 * 60 * 1000;

/**
 * Returns the student code of the account that just registered.
 *
 * It answers only for the caller's own account: either the signed-in user,
 * or, when sign-up left no session (email confirmation), an account created
 * in the last few minutes. Any other user ID gets null, so the action can't
 * be used to look up other students' codes.
 */
export async function getStudentCodeByUserId(userId: string) {
  if (!userId || typeof userId !== "string") return null;

  try {
    const sessionClient = await createClient();
    const {
      data: { user: sessionUser },
    } = await sessionClient.auth.getUser();

    const admin = createAdminClient();

    if (sessionUser) {
      if (sessionUser.id !== userId) return null;
    } else {
      const { data: authData, error: authError } = await admin.auth.admin.getUserById(userId);
      const createdAt = authData?.user?.created_at ? Date.parse(authData.user.created_at) : NaN;
      if (authError || Number.isNaN(createdAt) || Date.now() - createdAt > NEW_ACCOUNT_WINDOW_MS) {
        return null;
      }
    }

    // 1. Get profile ID
    const { data: profile } = await admin
      .from("profiles")
      .select("id")
      .eq("auth_user_id", userId)
      .single();

    if (!profile) return null;

    // 2. Get student code
    const { data: studentProfile } = await admin
      .from("student_profiles")
      .select("student_code")
      .eq("profile_id", profile.id)
      .single();

    return studentProfile?.student_code || null;
  } catch (error) {
    console.error("Error fetching student code:", error);
    return null;
  }
}
