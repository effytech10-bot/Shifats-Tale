import { redirect } from "next/navigation";
import { resolveAuthenticatedDestination } from "./supabase/auth";
import { isStaffRole, STAFF_NO_ACCESS } from "./roles";

/**
 * Call at the top of a teacher page that only the main teacher may open
 * (students, batches, payments, finance, staff accounts; see src/lib/roles.ts).
 * A staff member is sent to a page that says so. The session lookup is cached
 * per request, so this adds no extra database call to the page.
 */
export async function blockStaffFromPage(to: string = STAFF_NO_ACCESS) {
  const { profile } = await resolveAuthenticatedDestination();
  if (isStaffRole(profile?.role)) {
    redirect(to);
  }
}
