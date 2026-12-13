import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Printer, ScanLine } from "lucide-react";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadBatchStudents, normalizeConfigRow } from "@/lib/omr/service";
import { checkRolls, ROLL_DIGIT_OPTIONS, DEFAULT_ROLL_DIGITS } from "@/lib/omr/roll";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { OmrSetupForm, type RollOption } from "./omr-setup-form";
import { OmrScanList, type ScanRow } from "@/components/omr/omr-scan-list";
import { cqFullMarksOf, normalizeCqConfigRow } from "@/lib/omr/cq-service";
import { CqStripForm } from "./cq-strip-form";

interface PageProps {
  params: Promise<{ examId: string }>;
}

export const dynamic = "force-dynamic";

export default async function ExamOmrPage({ params }: PageProps) {
  const { examId } = await params;
  const { destination } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/login");
  if (destination !== "TEACHER_DASHBOARD") redirect("/");

  const admin = createAdminClient();
  const { data: exam } = await admin
    .from("exams")
    .select("id, name, status, total_marks, exam_date, batch_id, batch:batches ( name, code ), subject:batch_subjects ( name )")
    .eq("id", examId)
    .maybeSingle();
  if (!exam) notFound();

  const [{ data: configRow }, students, { data: scanRows }, { data: cqRow }] = await Promise.all([
    admin.from("omr_exam_configs").select("*").eq("exam_id", examId).maybeSingle(),
    loadBatchStudents(admin, exam.batch_id),
    admin
      .from("omr_scans")
      .select("id, kind, roll, set_index, score, status, status_reason, student_id, scanned_at, received_at, reviewed_count, device:omr_devices ( name )")
      .eq("exam_id", examId)
      .neq("status", "DISCARDED")
      .order("received_at", { ascending: false })
      .limit(500),
    admin.from("omr_cq_configs").select("*").eq("exam_id", examId).maybeSingle(),
  ]);
  const cqConfig = cqRow ? normalizeCqConfigRow(cqRow) : null;
  const cqFull = cqFullMarksOf(Number(exam.total_marks), configRow ?? null);

  const config = configRow ? normalizeConfigRow(configRow) : null;
  const rollOptions: RollOption[] = ROLL_DIGIT_OPTIONS.map((digits) => {
    const check = checkRolls(students, digits);
    return {
      digits,
      collisions: check.collisions.map((c) => ({
        roll: c.roll,
        students: c.students.map((s) => ({ name: s.fullName, code: s.studentCode })),
      })),
      noRoll: check.noRoll.map((s) => ({ name: s.fullName, code: s.studentCode })),
    };
  });

  const nameById = new Map(students.map((s) => [s.studentId, `${s.fullName} (${s.studentCode})`]));
  const scans: ScanRow[] = (scanRows ?? []).map((s: any) => ({
    id: s.id,
    examId,
    examName: exam.name,
    roll: s.roll,
    setIndex: s.set_index,
    score: s.score === null ? null : Number(s.score),
    status: s.status,
    reason: s.status_reason,
    studentLabel: s.student_id ? nameById.get(s.student_id) ?? "Student no longer active in this batch" : null,
    hasStudent: !!s.student_id,
    scannedAt: s.scanned_at,
    deviceName: s.device?.name ?? null,
    kind: s.kind === "CQ" ? ("CQ" as const) : ("MCQ" as const),
  }));

  const batch = exam.batch as any;
  const currentDigits = config?.roll_digits ?? DEFAULT_ROLL_DIGITS;
  const currentClash = rollOptions.find((o) => o.digits === currentDigits)?.collisions.length ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between bg-white p-4 rounded-2xl border border-border/40 shadow-xs">
        <Link
          href={`/teacher/exams/${examId}`}
          className="inline-flex items-center gap-2 text-primary hover:text-primary-dark transition-colors font-bold text-xs"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to exam
        </Link>
        {config && (
          <Link
            href={`/teacher/exams/${examId}/omr/sheet`}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white hover:bg-primary-dark"
          >
            <Printer className="h-4 w-4" />
            Print OMR sheets
          </Link>
        )}
      </div>

      <DashboardPageHeader
        title={`OMR: ${exam.name}`}
        description={`${batch?.name ?? ""}${batch?.code ? ` (${batch.code})` : ""} · ${exam.exam_date} · total ${exam.total_marks} marks · ${students.length} active students`}
      />

      {config && currentClash > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          With {currentDigits}-digit rolls, {currentClash} roll{currentClash > 1 ? "s are" : " is"} shared by more than one student
          in this batch, so those sheets can&apos;t be matched. Choose more roll digits below before printing.
        </div>
      )}

      <OmrSetupForm
        examId={examId}
        totalMarks={Number(exam.total_marks)}
        examStatus={exam.status}
        hasScans={scans.some((s) => s.kind !== "CQ")}
        rollOptions={rollOptions}
        initial={
          config
            ? {
                questionCount: config.question_count,
                setCount: config.set_count,
                rollDigits: config.roll_digits,
                marksPerQuestion: config.marks_per_question,
                negativeMarks: config.negative_marks,
                answerKeys: config.answer_keys,
                scanningOpen: config.scanning_open,
                sheetCode: config.sheet_code,
              }
            : null
        }
      />

      <CqStripForm
        examId={examId}
        examStatus={exam.status}
        cqFullMarks={cqFull}
        hasMcqSheet={!!config}
        hasCqScans={scans.some((s) => s.kind === "CQ")}
        defaultRollDigits={config?.roll_digits ?? DEFAULT_ROLL_DIGITS}
        rollOptions={rollOptions}
        initial={
          cqConfig
            ? { rollDigits: cqConfig.roll_digits, scanningOpen: cqConfig.scanning_open, stripCode: cqConfig.strip_code }
            : null
        }
      />

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-primary">
          <ScanLine className="h-5 w-5" /> Scans for this exam
        </h2>
        <OmrScanList
          scans={scans}
          students={students.map((s) => ({ id: s.studentId, label: `${s.fullName} (${s.studentCode})` }))}
          emptyText="No scans yet. Pair a phone on the OMR Scanner page, then scan the sheets in the app."
        />
      </section>
    </div>
  );
}
