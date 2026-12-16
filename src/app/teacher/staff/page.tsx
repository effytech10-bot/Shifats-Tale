import { redirect } from "next/navigation";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { requireAdminTeacher } from "@/lib/auth-guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { listStaff } from "@/lib/staff/service";
import { blockStaffFromPage } from "@/lib/staff-guard";
import { StaffManager } from "./staff-manager";

export const dynamic = "force-dynamic";

export default async function TeacherStaffPage() {
  await blockStaffFromPage();
  try {
    await requireAdminTeacher();
  } catch {
    redirect("/login");
  }

  const result = await listStaff(createAdminClient());

  return (
    <div className="space-y-8">
      <DashboardPageHeader
        title="Staff Accounts"
        description="ইমেইল আর পাসওয়ার্ড দিয়ে staff-এর লগইন বানান। Staff সব কাজের পাতা খুলতে পারবে, শুধু Overview, Manage Students, Manage Batches, Payment Ledger আর Finance Management ছাড়া।"
      />
      <StaffManager
        initialStaff={result.ok ? result.data : []}
        loadError={result.ok ? null : result.message}
      />
    </div>
  );
}
