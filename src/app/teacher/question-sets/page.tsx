import React from "react";
import { redirect } from "next/navigation";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { QuestionSetStudio } from "@/features/question-sets/components/QuestionSetStudio";

export const dynamic = "force-dynamic";

export default async function QuestionSetsPage() {
  const { destination } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/login");
  if (destination !== "TEACHER_DASHBOARD") redirect("/");

  return (
    <div className="space-y-6">
      <DashboardPageHeader
        title="প্রশ্ন সেট জেনারেটর"
        description="প্রশ্নপত্রের ছবি বা PDF আপলোড করো, উত্তর দাও, প্রশ্ন ব্যাংকে রাখো, তারপর এলোমেলো করে কয়েকটা সেট বানিয়ে প্রিন্ট করো। পরীক্ষার সাথে যুক্ত করলে OMR অ্যাপে স্ক্যান হয়ে নম্বর ছাত্রের রেজাল্টে চলে যায়।"
      />
      <QuestionSetStudio />
    </div>
  );
}
