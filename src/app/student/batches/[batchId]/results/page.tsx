import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Award } from "lucide-react";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStudentExamResults } from "@/lib/results/data";
import { btnCls, EmptyState } from "@/components/results/result-ui";
import { ResultsList } from "@/components/results/results-overview";

interface PageProps {
  params: Promise<{ batchId: string }>;
}

export default async function StudentBatchResultsPage({ params }: PageProps) {
  const { batchId } = await params;
  const { destination, studentProfile } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/login");
  if (!studentProfile) redirect("/");

  const supabase = await createClient();

  // The student must be actively enrolled in this batch.
  const { data: enrollment, error: enrollError } = await supabase
    .from("enrollments")
    .select("id")
    .eq("student_id", studentProfile.id)
    .eq("batch_id", batchId)
    .eq("status", "ACTIVE")
    .maybeSingle();
  if (enrollError || !enrollment) redirect("/student?error=unauthorized_batch");

  const { data: batch, error: batchError } = await supabase.from("batches").select("id, name, code").eq("id", batchId).single();
  if (batchError || !batch) notFound();

  // Own published results only; see getStudentExamResults.
  const results = await getStudentExamResults(createAdminClient(), studentProfile.id, [batchId], { publishedOnly: true });

  return (
    <div className="font-bengali mx-auto max-w-4xl space-y-6">
      <div className="space-y-3">
        <Link href={`/student/batches/${batchId}`} className={btnCls("ghost")}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          ব্যাচের পাতা
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-text sm:text-[28px]">{batch.name}: ফলাফল</h1>
          <p className="mt-1 text-[15px] text-muted">এই ব্যাচের প্রকাশিত সব পরীক্ষা। একটায় চাপ দিলে প্রশ্ন ধরে উত্তর দেখা যাবে।</p>
        </div>
      </div>

      {results.length ? (
        <ResultsList results={results} detailHref={(r) => `/student/batches/${batchId}/exams/${r.examId}`} />
      ) : (
        <EmptyState
          icon={Award}
          title="এই ব্যাচে এখনো কোনো ফল প্রকাশ হয়নি"
          action={
            <Link href="/student/results" className={btnCls("secondary")}>
              আমার সব ফলাফল
            </Link>
          }
        >
          শিক্ষক কোনো পরীক্ষার ফল প্রকাশ করলে এখানে দেখা যাবে।
        </EmptyState>
      )}
    </div>
  );
}
