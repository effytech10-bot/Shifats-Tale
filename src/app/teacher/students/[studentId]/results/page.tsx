import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Award, ClipboardCheck, ExternalLink, FileText, Info, X } from "lucide-react";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { uuid } from "@/lib/practice/model";
import { attemptDetail, attemptsOfStudent, type AttemptDetail, type StudentAttemptRow } from "@/lib/practice/self-exam-service";
import { SelfExamAttemptList, SelfExamAttemptSummary } from "@/features/self-exams/SelfExamAttemptList";
import { SelfExamResult } from "@/features/self-exams/SelfExamResult";
import { getStudentExamResults } from "@/lib/results/data";
import { bnMark, bnNum, SET_LABELS } from "@/lib/results/insights";
import { bnDate, btnCls, Card, ChapterBars, EmptyState, LinkTabs, MarkParts, Notice, Pill, SectionTitle, Stat } from "@/components/results/result-ui";
import { ResultsList, ResultsSummary } from "@/components/results/results-overview";
import { QuestionReview } from "@/components/results/question-review";

interface PageProps {
  params: Promise<{ studentId: string }>;
  searchParams: Promise<{ exam?: string; tab?: string; attempt?: string }>;
}

export default async function TeacherStudentResultsPage({ params, searchParams }: PageProps) {
  const { studentId } = await params;
  const { exam: openExamId, tab: tabParam, attempt: attemptId } = await searchParams;
  const tab = tabParam === "self" ? "self" : "real";

  const { destination } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/login");
  if (destination !== "TEACHER_DASHBOARD") redirect("/");

  const supabase = await createClient();
  const { data: student, error } = await supabase
    .from("student_profiles")
    .select("id, student_code, profile:profiles (full_name)")
    .eq("id", studentId)
    .single();
  if (error || !student) notFound();
  const name = ((Array.isArray(student.profile) ? student.profile[0] : student.profile) as { full_name?: string } | null)?.full_name ?? "ছাত্র";

  const { data: enrollments } = await supabase.from("enrollments").select("batch_id").eq("student_id", studentId);
  const batchIds = [...new Set((enrollments ?? []).map((e: any) => e.batch_id as string))];
  const results = await getStudentExamResults(supabase, studentId, batchIds, { publishedOnly: false });
  const open = openExamId ? results.find((r) => r.examId === openExamId) ?? null : null;
  const base = `/teacher/students/${studentId}/results`;
  const selfBase = `${base}?tab=self`;

  // Self-exam sheets are practice (practice_attempts), shown apart and never mixed into exam_results.
  // The service client is used after the teacher check above, as on the teacher's self-exam marks list.
  const admin = createAdminClient();
  const selfRows = await attemptsOfStudent(admin, studentId).catch(() => "error" as const);
  const selfCount = Array.isArray(selfRows) && selfRows.length ? selfRows.length : undefined;
  let openAttempt: AttemptDetail | null = null;
  if (tab === "self" && attemptId && uuid.safeParse(attemptId).success) {
    // passing studentId keeps the sheet to this student's own
    // eslint-disable-next-line react-hooks/purity
    openAttempt = await attemptDetail(admin, attemptId, studentId, new Date()).catch(() => null);
  }

  return (
    <div className="font-bengali mx-auto max-w-4xl space-y-8">
      <div className="space-y-3">
        <Link href={`/teacher/students/${studentId}`} className={btnCls("ghost")}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          ছাত্রের প্রোফাইল
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-muted">রোল/আইডি {student.student_code}</p>
            <h1 className="mt-1 text-2xl font-bold text-text sm:text-[28px]">{name}: ফলাফল</h1>
            <p className="mt-1 text-[15px] text-muted">
              {tab === "self"
                ? "ছাত্র নিজে নিজে যে সেলফ পরীক্ষা দিয়েছে। এগুলো অনুশীলন, আসল ফলাফল, মেধাক্রম বা রিপোর্টে ধরা হয় না।"
                : "সব পরীক্ষা, ফল প্রকাশ না হওয়াগুলোও। ছাত্র শুধু প্রকাশিতগুলো দেখে।"}
            </p>
          </div>
          <Link href={`/teacher/reports/student-progress/${studentId}`} className={btnCls("secondary")}>
            <FileText className="h-4 w-4" aria-hidden />
            অগ্রগতির রিপোর্ট
          </Link>
        </div>
        <LinkTabs
          label="ফলাফলের ধরন"
          tabs={[
            { href: base, label: "আসল পরীক্ষা", active: tab === "real" },
            { href: selfBase, label: "সেলফ পরীক্ষা", count: selfCount, active: tab === "self" },
          ]}
        />
      </div>

      {tab === "self" ? (
        <SelfTab rows={selfRows} open={openAttempt} selfBase={selfBase} wantedAttempt={!!attemptId} />
      ) : (
        <>

      {open && (
        <Card className="space-y-5 border-primary p-5 sm:p-6" id="exam">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-muted">
                {bnDate(open.examDate)} · {open.batchName}
              </p>
              <h2 className="mt-0.5 text-xl font-bold text-text">{open.name}</h2>
            </div>
            <Link href={base} className={btnCls("ghost")} aria-label="এই পরীক্ষা বন্ধ করো">
              <X className="h-5 w-5" aria-hidden />
            </Link>
          </div>

          {open.attendance === "ABSENT" ? (
            <Pill tone="neutral">অনুপস্থিত</Pill>
          ) : open.obtained === null ? (
            <p className="text-[15px] text-muted">এই পরীক্ষায় নম্বর এখনো দেওয়া হয়নি।</p>
          ) : (
            <div className="space-y-3">
              <p className="leading-tight">
                <span className={open.passed === false ? "text-[32px] font-bold text-danger" : "text-[32px] font-bold text-text"}>{bnMark(open.obtained)}</span>
                <span className="text-lg text-muted"> / {bnMark(open.totalMarks)}</span>
                {open.passed === false && <Pill tone="danger" className="ml-3 align-middle">ফেল</Pill>}
              </p>
              <MarkParts mcq={open.mcq} cq={open.cq} partFull={open.figures?.partFullMarks ?? null} />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="গ্রেড" value={open.grade ?? "–"} />
                <Stat label="মেধাক্রম" value={open.rank === null ? "–" : bnNum(open.rank)} />
                <Stat label="ব্যাচের গড়" value={bnMark(open.figures?.stats.average ?? null)} />
                <Stat label="ব্যাচে সর্বোচ্চ" value={bnMark(open.figures?.stats.highest ?? null)} />
              </div>
            </div>
          )}

          {open.review ? (
            <>
              {open.review.chapters.length > 0 && (
                <div className="space-y-3">
                  <SectionTitle title="অধ্যায় ধরে" />
                  <ChapterBars chapters={open.review.chapters} />
                </div>
              )}
              <div className="space-y-3">
                <SectionTitle
                  title="MCQ খাতা"
                  hint={`ঠিক ${bnNum(open.review.counts.correct)}, ভুল ${bnNum(open.review.counts.wrong + open.review.counts.invalid)}, ফাঁকা ${bnNum(open.review.counts.blank)}${open.review.setIndex !== null ? ` · ${SET_LABELS[open.review.setIndex] ?? ""} সেট` : ""}`}
                />
                {!open.review.linkedToBank && (
                  <Notice tone="neutral" icon={Info}>
                    প্রশ্নপত্রের প্রশ্নগুলো প্রশ্নব্যাংকের সাথে মেলানো নেই, তাই শুধু উত্তর দেখা যাচ্ছে।
                  </Notice>
                )}
                <QuestionReview rows={open.review.rows} showExplanations />
              </div>
            </>
          ) : (
            open.attendance === "PRESENT" && <p className="text-[15px] text-muted">এই পরীক্ষার MCQ খাতা অ্যাপে স্ক্যান হয়নি।</p>
          )}

          <Link href={`/teacher/exams/${open.examId}`} className={btnCls("secondary")}>
            <ExternalLink className="h-4 w-4" aria-hidden />
            পুরো পরীক্ষার পাতা
          </Link>
        </Card>
      )}

      {results.length === 0 ? (
        <EmptyState icon={Award} title="এখনো কোনো পরীক্ষা নেই">
          এই ছাত্রের ব্যাচে পরীক্ষা নেওয়া হলে নম্বর এখানে দেখা যাবে।
        </EmptyState>
      ) : (
        <>
          <ResultsSummary results={results} who="teacher" />
          <section className="space-y-4">
            <SectionTitle title="পরীক্ষাগুলো" hint="একটায় চাপ দিলে সেই পরীক্ষার খাতা উপরে খুলবে।" />
            <ResultsList results={results} detailHref={(r) => `${base}?exam=${r.examId}#exam`} />
          </section>
        </>
      )}
        </>
      )}
    </div>
  );
}

/** The self-exam tab for a teacher: one opened sheet on top (if any), then every sheet the student sent. */
function SelfTab({
  rows,
  open,
  selfBase,
  wantedAttempt,
}: {
  rows: StudentAttemptRow[] | null | "error";
  open: AttemptDetail | null;
  selfBase: string;
  wantedAttempt: boolean;
}) {
  if (rows === "error") {
    return (
      <Notice tone="danger" icon={Info}>
        সেলফ পরীক্ষার নম্বর এখন আনা গেল না। একটু পরে পাতাটা আবার খোলো।
      </Notice>
    );
  }
  if (rows === null || rows.length === 0) {
    return (
      <EmptyState icon={ClipboardCheck} title="এই ছাত্র এখনো কোনো সেলফ পরীক্ষা দেয়নি">
        প্রশ্ন সেটের পাতা থেকে ব্যাচে সেলফ পরীক্ষা পাঠালে, ছাত্র অ্যাপে শিট স্ক্যান করলে নম্বর এখানে আসবে।
      </EmptyState>
    );
  }
  return (
    <div className="space-y-6">
      {open ? (
        <Card className="space-y-5 border-primary p-5 sm:p-6" id="attempt">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm text-muted">
                {bnNum(open.attempt.attemptNo)} নম্বর বার{open.exam.subject ? ` · ${open.exam.subject}` : ""}
              </p>
              <h2 className="mt-0.5 text-xl font-bold text-text">{open.exam.title}</h2>
            </div>
            <Link href={selfBase} className={btnCls("ghost")} aria-label="এই শিট বন্ধ করো">
              <X className="h-5 w-5" aria-hidden />
            </Link>
          </div>
          <SelfExamResult detail={open} imageBase={`/api/self-exams/${open.exam.id}/image/`} who="teacher" />
        </Card>
      ) : (
        wantedAttempt && (
          <Notice tone="warning" icon={Info}>
            এই শিটটা পাওয়া যায়নি। হয়তো মুছে ফেলা হয়েছে, বা এটা অন্য ছাত্রের।
          </Notice>
        )
      )}
      <SelfExamAttemptSummary rows={rows} />
      <section className="space-y-4">
        <SectionTitle title="জমা দেওয়া শিটগুলো" hint="একটায় চাপ দিলে প্রতিটা প্রশ্নে ছাত্রের উত্তর আর সঠিক উত্তর উপরে খুলবে।" />
        <SelfExamAttemptList rows={rows} detailHref={(r) => `${selfBase}&attempt=${r.id}#attempt`} />
      </section>
    </div>
  );
}
