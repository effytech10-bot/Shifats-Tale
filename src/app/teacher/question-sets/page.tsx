import React from "react";
import { redirect } from "next/navigation";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { QuestionSetStudio } from "@/features/question-sets/components/QuestionSetStudio";

export const dynamic = "force-dynamic";

export default async function QuestionSetsPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const { tab } = await searchParams;
  const { destination } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/login");
  if (destination !== "TEACHER_DASHBOARD") redirect("/");

  const t = Array.isArray(tab) ? tab[0] : tab;
  const initialTab = t === "bank" || t === "exams" || t === "generate" || t === "extract" ? t : "extract";

  return (
    <QuestionSetStudio
      initialTab={initialTab}
      header={
        <DashboardPageHeader
          title="প্রশ্ন ব্যাংক ও সেট জেনারেটর"
          description="প্রশ্নপত্রের ছবি বা PDF আপলোড করো, উত্তর দাও, শ্রেণি-বিষয়-অধ্যায় ধরে প্রশ্ন ব্যাংকে রাখো, তারপর এলোমেলো করে কয়েকটা সেট বানিয়ে প্রিন্ট করো। পরীক্ষার সাথে যুক্ত করলে OMR অ্যাপে স্ক্যান হয়ে নম্বর ছাত্রের রেজাল্টে চলে যায়।"
        />
      }
    />
  );
}
