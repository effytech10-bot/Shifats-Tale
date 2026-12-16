"use server";

import { revalidatePath } from "next/cache";
import { createAuditLog } from "@/lib/audit";
import { requireAdminTeacher } from "@/lib/auth-guards";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createStaffAccount,
  setStaffActive,
  setStaffPassword,
  type StaffRow,
} from "@/lib/staff/service";

/**
 * Staff account actions. Only the main teacher account can call these
 * (requireAdminTeacher); staff themselves get a refusal. The service-role
 * client is made here on the server and never sent to the browser.
 * Passwords are never written to the audit log.
 */

type ActionResult<T = null> = { success: true; data: T } | { success: false; message: string };

const NOT_ALLOWED = "এই কাজ শুধু মূল শিক্ষকের অ্যাকাউন্ট থেকে করা যায়।";

async function adminOnly() {
  try {
    const { profile } = await requireAdminTeacher();
    return profile;
  } catch {
    return null;
  }
}

export async function createStaffAction(input: {
  fullName: string;
  email: string;
  password: string;
}): Promise<ActionResult<StaffRow>> {
  const teacher = await adminOnly();
  if (!teacher) return { success: false, message: NOT_ALLOWED };

  const result = await createStaffAccount(createAdminClient(), input);
  if (!result.ok) return { success: false, message: result.message };

  await createAuditLog({
    actorProfileId: teacher.id,
    action: "STAFF_ACCOUNT_CREATED",
    entityType: "profiles",
    entityId: result.data.id,
    newValue: { full_name: result.data.fullName, email: result.data.email, role: "STAFF" },
  });
  revalidatePath("/teacher/staff");
  return { success: true, data: result.data };
}

export async function setStaffActiveAction(
  staffId: string,
  active: boolean
): Promise<ActionResult<StaffRow>> {
  const teacher = await adminOnly();
  if (!teacher) return { success: false, message: NOT_ALLOWED };

  const result = await setStaffActive(createAdminClient(), staffId, active === true);
  if (!result.ok) return { success: false, message: result.message };

  await createAuditLog({
    actorProfileId: teacher.id,
    action: active ? "STAFF_ACCOUNT_ENABLED" : "STAFF_ACCOUNT_DISABLED",
    entityType: "profiles",
    entityId: result.data.id,
    newValue: { account_status: result.data.status },
  });
  revalidatePath("/teacher/staff");
  return { success: true, data: result.data };
}

export async function setStaffPasswordAction(
  staffId: string,
  password: string
): Promise<ActionResult> {
  const teacher = await adminOnly();
  if (!teacher) return { success: false, message: NOT_ALLOWED };

  const result = await setStaffPassword(createAdminClient(), staffId, password);
  if (!result.ok) return { success: false, message: result.message };

  await createAuditLog({
    actorProfileId: teacher.id,
    action: "STAFF_PASSWORD_RESET",
    entityType: "profiles",
    entityId: staffId,
  });
  return { success: true, data: null };
}
