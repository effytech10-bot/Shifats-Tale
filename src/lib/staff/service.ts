import { z } from "zod";

/**
 * Staff accounts: made, listed, paused and given a new password by the main
 * teacher. Every function takes the service-role client from the caller
 * (server actions only, after requireAdminTeacher), so the service role key
 * never reaches the browser, and the logic can be tested with a fake client.
 *
 * A staff member signs in with the same login page as everyone else. The
 * database trigger that makes a profile for every new auth user usually makes
 * a student profile, because Supabase adds app_metadata only after the insert;
 * createStaffAccount then turns that fresh record into a STAFF profile. The
 * STAFF role itself comes from
 * supabase/migrations/20261216000000_staff_role.sql.
 */

export const staffCreateSchema = z.object({
  fullName: z.string().trim().min(2, "নাম অন্তত ২ অক্ষরের দিন").max(80, "নাম ৮০ অক্ষরের মধ্যে দিন"),
  email: z.string().trim().toLowerCase().email("সঠিক ইমেইল দিন").max(254),
  password: z
    .string()
    .min(8, "পাসওয়ার্ড অন্তত ৮ অক্ষরের দিন")
    .max(72, "পাসওয়ার্ড ৭২ অক্ষরের মধ্যে দিন"),
});

export const staffPasswordSchema = staffCreateSchema.shape.password;

export type StaffCreateInput = z.input<typeof staffCreateSchema>;

export interface StaffRow {
  id: string;
  authUserId: string | null;
  fullName: string;
  email: string;
  status: "ACTIVE" | "DISABLED" | "ARCHIVED";
  createdAt: string;
}

export type StaffResult<T = null> = { ok: true; data: T } | { ok: false; message: string };

/** Long enough to mean "until turned on again"; Supabase takes hours. */
const BAN_FOREVER = "876000h";

export const STAFF_MIGRATION_MISSING =
  "Staff বানানোর জন্য Supabase-এ নতুন SQL (20261216000000_staff_role.sql) এখনো চালানো হয়নি। সেটা চালিয়ে আবার চেষ্টা করুন।";

function toRow(p: any): StaffRow {
  return {
    id: p.id,
    authUserId: p.auth_user_id ?? null,
    fullName: p.full_name,
    email: p.email,
    status: p.account_status,
    createdAt: p.created_at,
  };
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message || "তথ্য ঠিক নেই";
}

export async function listStaff(admin: any): Promise<StaffResult<StaffRow[]>> {
  const { data, error } = await admin
    .from("profiles")
    .select("id, auth_user_id, full_name, email, account_status, created_at")
    .eq("role", "STAFF")
    .order("created_at", { ascending: true });
  if (error) {
    // Before the migration the enum has no STAFF value and Postgres refuses the filter.
    if (/invalid input value for enum/i.test(error.message || "")) {
      return { ok: false, message: STAFF_MIGRATION_MISSING };
    }
    return { ok: false, message: "Staff-এর তালিকা আনা গেল না।" };
  }
  return { ok: true, data: (data || []).map(toRow) };
}

export async function createStaffAccount(admin: any, raw: unknown): Promise<StaffResult<StaffRow>> {
  const parsed = staffCreateSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const { fullName, email, password } = parsed.data;

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
    app_metadata: { role: "STAFF" },
  });
  if (createError || !created?.user) {
    const msg = createError?.message || "";
    if (/already|registered|exists/i.test(msg)) {
      return { ok: false, message: "এই ইমেইলে আগেই একটা অ্যাকাউন্ট আছে। অন্য ইমেইল দিন।" };
    }
    if (/password/i.test(msg)) {
      return { ok: false, message: "পাসওয়ার্ডটা Supabase নিল না। আরেকটু শক্ত পাসওয়ার্ড দিন।" };
    }
    return { ok: false, message: "অ্যাকাউন্ট বানানো গেল না। একটু পরে আবার চেষ্টা করুন।" };
  }

  const authUserId: string = created.user.id;
  const columns = "id, auth_user_id, full_name, email, account_status, created_at, role";
  const { data: profile } = await admin
    .from("profiles")
    .select(columns)
    .eq("auth_user_id", authUserId)
    .maybeSingle();

  if (profile?.role === "STAFF") return { ok: true, data: toRow(profile) };

  // Supabase writes app_metadata after the new auth user row is inserted, so
  // the new-user trigger usually cannot see role = STAFF yet and makes a
  // student profile. This user was created a moment ago by the main teacher,
  // so turn that fresh student record into a staff profile here.
  if (profile?.role === "STUDENT") {
    const { error: studentError } = await admin
      .from("student_profiles")
      .delete()
      .eq("profile_id", profile.id);
    const { data: converted, error: roleError } = studentError
      ? { data: null, error: studentError }
      : await admin
          .from("profiles")
          .update({ role: "STAFF" })
          .eq("id", profile.id)
          .select(columns)
          .single();

    if (!roleError && converted?.role === "STAFF") return { ok: true, data: toRow(converted) };

    // Undo, so no half-made account is left behind with this email.
    await admin.auth.admin.deleteUser(authUserId);
    if (/invalid input value for enum/i.test(roleError?.message || "")) {
      return { ok: false, message: STAFF_MIGRATION_MISSING };
    }
    return { ok: false, message: "অ্যাকাউন্ট বানানো গেল না। একটু পরে আবার চেষ্টা করুন।" };
  }

  // No profile at all: undo, so no stray login is left behind.
  await admin.auth.admin.deleteUser(authUserId);
  return { ok: false, message: "অ্যাকাউন্ট বানানো গেল না। একটু পরে আবার চেষ্টা করুন।" };
}

async function loadStaff(admin: any, profileId: string): Promise<any | null> {
  if (typeof profileId !== "string" || !/^[0-9a-f-]{36}$/i.test(profileId)) return null;
  const { data } = await admin
    .from("profiles")
    .select("id, auth_user_id, full_name, email, account_status, created_at, role")
    .eq("id", profileId)
    .maybeSingle();
  // Only staff can be changed here, never the main teacher or a student.
  if (!data || data.role !== "STAFF") return null;
  return data;
}

/**
 * Turns a staff account off (they can no longer sign in, and phones they paired
 * for OMR scanning stop working) or back on. Nothing they made is deleted.
 */
export async function setStaffActive(
  admin: any,
  profileId: string,
  active: boolean
): Promise<StaffResult<StaffRow>> {
  const staff = await loadStaff(admin, profileId);
  if (!staff) return { ok: false, message: "এই staff অ্যাকাউন্ট পাওয়া গেল না।" };

  if (staff.auth_user_id) {
    const { error: banError } = await admin.auth.admin.updateUserById(staff.auth_user_id, {
      ban_duration: active ? "none" : BAN_FOREVER,
    });
    if (banError) return { ok: false, message: "লগইন বন্ধ/চালু করা গেল না। আবার চেষ্টা করুন।" };
  }

  const { data: updated, error } = await admin
    .from("profiles")
    .update({ account_status: active ? "ACTIVE" : "DISABLED" })
    .eq("id", staff.id)
    .select("id, auth_user_id, full_name, email, account_status, created_at")
    .single();
  if (error || !updated) return { ok: false, message: "অবস্থা বদলানো গেল না। আবার চেষ্টা করুন।" };

  if (!active) {
    await admin
      .from("omr_devices")
      .update({ revoked_at: new Date().toISOString() })
      .eq("paired_by", staff.id)
      .is("revoked_at", null);
  }

  return { ok: true, data: toRow(updated) };
}

export async function setStaffPassword(
  admin: any,
  profileId: string,
  password: unknown
): Promise<StaffResult> {
  const parsed = staffPasswordSchema.safeParse(password);
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const staff = await loadStaff(admin, profileId);
  if (!staff || !staff.auth_user_id) return { ok: false, message: "এই staff অ্যাকাউন্ট পাওয়া গেল না।" };

  const { error } = await admin.auth.admin.updateUserById(staff.auth_user_id, { password: parsed.data });
  if (error) return { ok: false, message: "পাসওয়ার্ড বদলানো গেল না। আরেকটু শক্ত পাসওয়ার্ড দিয়ে চেষ্টা করুন।" };
  return { ok: true, data: null };
}
