import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Award, ClipboardCheck, Info, SearchX } from "lucide-react";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStudentExamResults } from "@/lib/results/data";
import { bnNum } from "@/lib/results/insights";
import { btnCls, Card, EmptyState, EXAM_TYPE_BN, LinkTabs, Notice, SectionTitle } from "@/components/results/result-ui";
import { attemptsOfStudent, type StudentAttemptRow } from "@/lib/practice/self-exam-service";
import { SelfExamAttemptList, SelfExamAttemptSummary } from "@/features/self-exams/SelfExamAttemptList";
import { ResultsList, ResultsSummary } from "@/components/results/results-overview";

interface PageProps {
  searchParams: Promise<{ tab?: string; batchId?: string; examType?: string; startDate?: string; endDate?: string }>;
}

const fieldCls =
  "min-h-12 w-full rounded-xl border border-line-strong bg-card px-3 text-base text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-10 sm:text-[15px]";

export default async function StudentResultsPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const tab = sp.tab === "self" ? "self" : "real";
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

  // Self-exam sheets live in practice_attempts, never in exam_results, so the two tabs never mix.
  const admin = createAdminClient();
  // a failure here must not take the real-exam tab down with it
  const selfRows = await attemptsOfStudent(admin, studentProfile.id).catch(() => "error" as const);
  const selfCount = Array.isArray(selfRows) && selfRows.length ? selfRows.length : undefined;

  const header = (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-text sm:text-[28px]">আমার ফলাফল</h1>
        <p className="mt-1 text-[15px] text-muted">
          {tab === "self"
            ? "নিজে নিজে দেওয়া সেলফ পরীক্ষার নম্বর। এগুলো অনুশীলন, আসল পরীক্ষার ফলাফলে যোগ হয় না।"
            : "প্রকাশিত সব পরীক্ষার নম্বর, MCQ আর CQ আলাদা করে, আর কোন অধ্যায়ে কেমন করছ।"}
        </p>
      </div>
      <LinkTabs
        label="ফলাফলের ধরন"
        tabs={[
          { href: "/student/results", label: "আসল পরীক্ষা", active: tab === "real" },
          { href: "/student/results?tab=self", label: "সেলফ পরীক্ষা", count: selfCount, active: tab === "self" },
        ]}
      />
    </div>
  );

  if (tab === "self") {
    return (
      <div className="font-bengali mx-auto max-w-4xl space-y-6">
        {header}
        <SelfTab rows={selfRows} />
      </div>
    );
  }

  if (!activeBatchIds.length) {
    return (
      <div className="font-bengali mx-auto max-w-4xl space-y-6">
        {header}
        <EmptyState icon={Award} title="তুমি এখন কোনো ব্যাচে নেই">
          কোনো ব্যাচে ভর্তি থাকলে সেই ব্যাচের প্রকাশিত ফলাফল এখানে দেখা যাবে।
        </EmptyState>
      </div>
    );
  }

  // Only this student's own results, only published, only in batches they are
  // actively in. The service client is used because RLS keeps OMR scans to
  // teachers; batch figures are averages, never other students' rows.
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
        {header}
        <EmptyState icon={Award} title="এখনো কোনো ফল প্রকাশ হয়নি">
          শিক্ষক কোনো পরীক্ষার ফল প্রকাশ করলে এখানে দেখা যাবে।
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="font-bengali mx-auto max-w-4xl space-y-8">
      {header}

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

/** The self-exam tab: every sheet this student submitted, each opening its answers against the key. */
function SelfTab({ rows }: { rows: StudentAttemptRow[] | null | "error" }) {
  if (rows === "error") {
    return (
      <Notice tone="danger" icon={Info}>
        সেলফ পরীক্ষার নম্বর এখন আনা গেল না। একটু পরে পাতাটা আবার খোলো।
      </Notice>
    );
  }
  if (rows === null || rows.length === 0) {
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="এখনো কোনো সেলফ পরীক্ষা দাওনি"
        action={
          <Link href="/student/self-exams" className={btnCls("secondary")}>
            সেলফ পরীক্ষার পাতা
          </Link>
        }
      >
        সেলফ পরীক্ষার PDF নামিয়ে শিটে উত্তর ভরাট করো, তারপর অ্যাপে স্ক্যান করলে নম্বর এখানে আসবে।
      </EmptyState>
    );
  }
  return (
    <div className="space-y-6">
      <Notice tone="info" icon={Info}>
        এই নম্বরগুলো শুধু তোমার অনুশীলনের জন্য। আসল পরীক্ষার গড়, মেধাক্রম বা রিপোর্টে এগুলো ধরা হয় না।
      </Notice>
      <SelfExamAttemptSummary rows={rows} />
      <section className="space-y-4">
        <SectionTitle title="জমা দেওয়া শিটগুলো" hint="একটায় চাপ দিলে প্রতিটা প্রশ্নে তোমার উত্তর আর সঠিক উত্তর দেখা যাবে।" />
        <SelfExamAttemptList rows={rows} detailHref={(r) => `/student/self-exams/${r.examId}/attempts/${r.id}`} />
      </section>
    </div>
  );
}
