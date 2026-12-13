import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Award, SearchX } from "lucide-react";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStudentExamResults } from "@/lib/results/data";
import { bnNum } from "@/lib/results/insights";
import { btnCls, Card, EmptyState, EXAM_TYPE_BN, SectionTitle } from "@/components/results/result-ui";
import { ResultsList, ResultsSummary } from "@/components/results/results-overview";

interface PageProps {
  searchParams: Promise<{ batchId?: string; examType?: string; startDate?: string; endDate?: string }>;
}

const fieldCls =
  "min-h-12 w-full rounded-xl border border-line-strong bg-card px-3 text-base text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-10 sm:text-[15px]";

export default async function StudentResultsPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const batchId = sp.batchId || "";
  const examType = sp.examType || "";
  const startDate = sp.startDate || "";
  const endDate = sp.endDate || "";

  const { destination, studentProfile } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/login");
  if (!studentProfile) redirect("/");

  const supabase = await createClient();
  const { data: enrollments } = await supabase
    .from("enrollments")
    .select("batch_id, batch:batches (id, name, code)")
    .eq("student_id", studentProfile.id)
    .eq("status", "ACTIVE");

  const batches = (enrollments ?? [])
    .map((e: any) => (Array.isArray(e.batch) ? e.batch[0] : e.batch))
    .filter(Boolean) as { id: string; name: string; code: string }[];
  const activeBatchIds = (enrollments ?? []).map((e: any) => e.batch_id as string);

  const title = (
    <div>
      <h1 className="text-2xl font-bold text-text sm:text-[28px]">আমার ফলাফল</h1>
      <p className="mt-1 text-[15px] text-muted">প্রকাশিত সব পরীক্ষার নম্বর, MCQ আর CQ আলাদা করে, আর কোন অধ্যায়ে কেমন করছ।</p>
    </div>
  );

  if (!activeBatchIds.length) {
    return (
      <div className="font-bengali mx-auto max-w-4xl space-y-6">
        {title}
        <EmptyState icon={Award} title="তুমি এখন কোনো ব্যাচে নেই">
          কোনো ব্যাচে ভর্তি থাকলে সেই ব্যাচের প্রকাশিত ফলাফল এখানে দেখা যাবে।
        </EmptyState>
      </div>
    );
  }

  // Only this student's own results, only published, only in batches they are
  // actively in. The service client is used because RLS keeps OMR scans to
  // teachers; batch figures are averages, never other students' rows.
  const admin = createAdminClient();
  const all = await getStudentExamResults(admin, studentProfile.id, activeBatchIds, { publishedOnly: true });
  const filtered = all.filter((r) => {
    if (batchId && r.batchId !== batchId) return false;
    if (examType && r.examType !== examType) return false;
    if (startDate && (!r.examDate || r.examDate < startDate)) return false;
    if (endDate && (!r.examDate || r.examDate > endDate)) return false;
    return true;
  });
  const filtering = !!(batchId || examType || startDate || endDate);

  if (!all.length) {
    return (
      <div className="font-bengali mx-auto max-w-4xl space-y-6">
        {title}
        <EmptyState icon={Award} title="এখনো কোনো ফল প্রকাশ হয়নি">
          শিক্ষক কোনো পরীক্ষার ফল প্রকাশ করলে এখানে দেখা যাবে।
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="font-bengali mx-auto max-w-4xl space-y-8">
      {title}

      <ResultsSummary results={all} who="student" />

      <section className="space-y-4">
        <SectionTitle title="পরীক্ষাগুলো" hint={`${bnNum(filtered.length)}টা পরীক্ষা। একটায় চাপ দিলে প্রশ্ন ধরে উত্তর দেখা যাবে।`} />

        <Card className="p-4 sm:p-5">
          <form method="GET" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1.5">
              <span className="block text-sm font-medium text-text">ব্যাচ</span>
              <select name="batchId" defaultValue={batchId} className={fieldCls}>
                <option value="">সব ব্যাচ</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="block text-sm font-medium text-text">পরীক্ষার ধরন</span>
              <select name="examType" defaultValue={examType} className={fieldCls}>
                <option value="">সব ধরন</option>
                {Object.entries(EXAM_TYPE_BN).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="block text-sm font-medium text-text">যে তারিখ থেকে</span>
              <input type="date" name="startDate" defaultValue={startDate} className={fieldCls} />
            </label>
            <label className="space-y-1.5">
              <span className="block text-sm font-medium text-text">যে তারিখ পর্যন্ত</span>
              <input type="date" name="endDate" defaultValue={endDate} className={fieldCls} />
            </label>
            <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
              <button type="submit" className={btnCls("primary")}>
                দেখাও
              </button>
              {filtering && (
                <Link href="/student/results" className={btnCls("ghost")}>
                  সব দেখাও
                </Link>
              )}
            </div>
          </form>
        </Card>

        {filtered.length ? (
          <ResultsList results={filtered} detailHref={(r) => `/student/batches/${r.batchId}/exams/${r.examId}`} />
        ) : (
          <EmptyState
            icon={SearchX}
            title="এই বাছাইয়ে কোনো পরীক্ষা নেই"
            action={
              <Link href="/student/results" className={btnCls("secondary")}>
                সব পরীক্ষা দেখাও
              </Link>
            }
          >
            ব্যাচ, ধরন বা তারিখ বদলে আবার দেখো।
          </EmptyState>
        )}
      </section>
    </div>
  );
}
