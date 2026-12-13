import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Download, FileQuestion, Info, Megaphone, MessageSquareText } from "lucide-react";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStudentExamResults } from "@/lib/results/data";
import { bnMark, bnNum, SET_LABELS } from "@/lib/results/insights";
import {
  bnDate,
  btnCls,
  Card,
  ChapterBars,
  EmptyState,
  EXAM_TYPE_BN,
  MarkParts,
  Notice,
  Pill,
  SectionTitle,
  Stat,
} from "@/components/results/result-ui";
import { QuestionReview } from "@/components/results/question-review";

interface PageProps {
  params: Promise<{ batchId: string; examId: string }>;
}

export default async function StudentExamScorePage({ params }: PageProps) {
  const { batchId, examId } = await params;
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

  const { data: exam, error: examError } = await supabase
    .from("exams")
    .select("id, name, batch_id, status, exam_type, exam_date, total_marks, pass_marks, result_publication_note, batches(name, code)")
    .eq("id", examId)
    .eq("batch_id", batchId)
    .maybeSingle();
  if (examError || !exam) notFound();
  if (exam.status !== "RESULT_PUBLISHED") redirect(`/student/batches/${batchId}?error=result_not_published`);

  // Checked above: this student's own published result in a batch they are in.
  // The service client is needed because RLS keeps OMR scans to teachers.
  const admin = createAdminClient();
  const all = await getStudentExamResults(admin, studentProfile.id, [batchId], { publishedOnly: true });
  const r = all.find((x) => x.examId === examId) ?? null;
  const batch = (Array.isArray(exam.batches) ? exam.batches[0] : exam.batches) as { name?: string } | null;
  const total = Number(exam.total_marks) || 0;
  const pass = exam.pass_marks === null ? null : Number(exam.pass_marks);

  const header = (
    <div className="space-y-3">
      <Link href={`/student/batches/${batchId}/results`} className={btnCls("ghost")}>
        <ArrowLeft className="h-4 w-4" aria-hidden />
        সব ফলাফল
      </Link>
      <div>
        <p className="text-sm text-muted">
          {batch?.name ?? ""} · {EXAM_TYPE_BN[exam.exam_type] ?? exam.exam_type} · {bnDate(exam.exam_date)}
        </p>
        <h1 className="mt-1 text-2xl font-bold text-text sm:text-[28px]">{exam.name}</h1>
      </div>
    </div>
  );

  if (!r) {
    return (
      <div className="font-bengali mx-auto max-w-3xl space-y-6">
        {header}
        <EmptyState icon={FileQuestion} title="তোমার নম্বর এখনো দেওয়া হয়নি">
          ফল প্রকাশ হয়েছে, কিন্তু এই পরীক্ষায় তোমার নম্বর তালিকায় নেই। ভুল মনে হলে তোমার শিক্ষককে জানাও।
        </EmptyState>
      </div>
    );
  }

  const absent = r.attendance === "ABSENT";
  const percent = r.obtained !== null && total > 0 ? Math.round((r.obtained / total) * 1000) / 10 : null;
  const stats = r.figures?.stats ?? null;
  const review = r.review;
  const wrong = review ? review.counts.wrong + review.counts.invalid : 0;

  return (
    <div className="font-bengali mx-auto max-w-3xl space-y-6">
      {header}

      <Card className="space-y-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-muted">তোমার নম্বর</p>
            {absent ? (
              <p className="mt-1 text-[32px] font-bold leading-tight text-muted">অনুপস্থিত</p>
            ) : (
              <p className="mt-1 leading-tight">
                <span className={r.passed === false ? "text-[40px] font-bold text-danger" : "text-[40px] font-bold text-text"}>{bnMark(r.obtained)}</span>
                <span className="text-xl text-muted"> / {bnMark(total)}</span>
              </p>
            )}
            {!absent && (
              <div className="mt-2">
                <MarkParts mcq={r.mcq} cq={r.cq} partFull={r.figures?.partFullMarks ?? null} />
              </div>
            )}
          </div>
          {absent ? (
            <Pill tone="neutral">অনুপস্থিত</Pill>
          ) : r.passed === true ? (
            <Pill tone="success">পাস</Pill>
          ) : r.passed === false ? (
            <Pill tone="danger">ফেল · পাস নম্বর {bnMark(pass)}</Pill>
          ) : null}
        </div>

        {!absent && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="শতকরা" value={percent === null ? "–" : `${bnNum(percent)}%`} />
            <Stat label="গ্রেড" value={r.grade ?? "–"} />
            <Stat label="মেধাক্রম" value={r.rank === null ? "–" : bnNum(r.rank)} sub={stats ? `${bnNum(stats.present)} জনের মধ্যে` : undefined} />
            <Stat label="ব্যাচের গড়" value={bnMark(stats?.average ?? null)} sub={stats && stats.highest !== null ? `সর্বোচ্চ ${bnMark(stats.highest)}` : undefined} />
          </div>
        )}

        <a href={`/api/exams/${examId}/result-pdf`} className={btnCls("secondary")}>
          <Download className="h-4 w-4" aria-hidden />
          ফলাফল PDF নামাও
        </a>
      </Card>

      {r.remarks && (
        <Notice tone="info" icon={MessageSquareText}>
          <b>শিক্ষকের মন্তব্য:</b> {r.remarks}
        </Notice>
      )}
      {exam.result_publication_note && (
        <Notice tone="warning" icon={Megaphone}>
          <b>ফল প্রকাশের নোট:</b> {exam.result_publication_note}
        </Notice>
      )}

      {!absent && review && (
        <>
          <Card className="space-y-4 p-5 sm:p-6">
            <SectionTitle
              title="MCQ খাতা"
              hint={review.setIndex !== null ? `তুমি ${SET_LABELS[review.setIndex] ?? bnNum(review.setIndex + 1)} সেটে পরীক্ষা দিয়েছ।` : undefined}
            />
            <div className="grid grid-cols-3 gap-3">
              <Stat label="ঠিক" value={bnNum(review.counts.correct)} tone="success" />
              <Stat label="ভুল" value={bnNum(wrong)} tone={wrong ? "danger" : undefined} />
              <Stat label="ফাঁকা" value={bnNum(review.counts.blank)} tone={review.counts.blank ? "warning" : undefined} />
            </div>
          </Card>

          {review.chapters.length > 0 && (
            <Card className="space-y-4 p-5 sm:p-6">
              <SectionTitle title="অধ্যায় ধরে" hint="যে অধ্যায়ে সবচেয়ে কম ঠিক, সেটা সবার উপরে। ৫০%-এর নিচে মানে ওই অধ্যায় আবার পড়া দরকার।" />
              <ChapterBars chapters={review.chapters} />
            </Card>
          )}

          <Card className="space-y-4 p-5 sm:p-6">
            <SectionTitle title="প্রশ্ন ধরে উত্তর" hint="তুমি কোনটা দাগিয়েছ আর সঠিক উত্তর কোনটা।" />
            {!review.linkedToBank && (
              <Notice tone="neutral" icon={Info}>
                এই প্রশ্নপত্রের প্রশ্নগুলো প্রশ্নব্যাংকের সাথে মেলানো নেই, তাই প্রশ্নের লেখা আর অধ্যায় দেখানো যাচ্ছে না। শুধু উত্তরগুলো আছে।
              </Notice>
            )}
            <QuestionReview rows={review.rows} showExplanations />
          </Card>
        </>
      )}

      {!absent && !review && (
        <Notice tone="neutral" icon={Info}>
          এই পরীক্ষার MCQ খাতা অ্যাপে স্ক্যান হয়নি, তাই প্রশ্ন ধরে হিসাব নেই।
        </Notice>
      )}
    </div>
  );
}
