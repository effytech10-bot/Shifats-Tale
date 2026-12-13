import React from "react";
import { redirect } from "next/navigation";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadBatchStudents } from "@/lib/omr/service";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { OmrScanList, type ScanRow } from "@/components/omr/omr-scan-list";
import { DevicePanel, type DeviceRow } from "./device-panel";

export const dynamic = "force-dynamic";

export default async function OmrScannerPage() {
  const { destination } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/login");
  if (destination !== "TEACHER_DASHBOARD") redirect("/");

  const admin = createAdminClient();
  const [{ data: deviceRows }, { data: scanRows }, { data: configRows }] = await Promise.all([
    admin
      .from("omr_devices")
      .select("id, name, last_seen_at, created_at, revoked_at")
      .is("revoked_at", null)
      .order("created_at", { ascending: false }),
    admin
      .from("omr_scans")
      .select("id, exam_id, kind, roll, set_index, score, status, status_reason, student_id, scanned_at, device:omr_devices ( name ), exam:exams ( name, batch_id )")
      .in("status", ["UNMATCHED", "HELD"])
      .order("received_at", { ascending: false })
      .limit(300),
    admin
      .from("omr_exam_configs")
      .select("exam_id, sheet_code, question_count, set_count, roll_digits, scanning_open, exam:exams ( name, exam_date, status )")
      .order("updated_at", { ascending: false })
      .limit(50),
  ]);

  const devices: DeviceRow[] = (deviceRows ?? []).map((d: any) => ({
    id: d.id,
    name: d.name,
    lastSeenAt: d.last_seen_at,
    createdAt: d.created_at,
  }));

  // Students of each batch that has scans waiting, for the "Choose student" lists.
  const batchIds = Array.from(new Set((scanRows ?? []).map((s: any) => s.exam?.batch_id).filter(Boolean))) as string[];
  const batchStudents = new Map<string, Awaited<ReturnType<typeof loadBatchStudents>>>();
  await Promise.all(batchIds.map(async (b) => batchStudents.set(b, await loadBatchStudents(admin, b))));

  const studentsByExam: Record<string, Array<{ id: string; label: string }>> = {};
  const scans: ScanRow[] = (scanRows ?? []).map((s: any) => {
    const list = batchStudents.get(s.exam?.batch_id) ?? [];
    studentsByExam[s.exam_id] = list.map((st) => ({ id: st.studentId, label: `${st.fullName} (${st.studentCode})` }));
    const student = list.find((st) => st.studentId === s.student_id);
    return {
      id: s.id,
      examId: s.exam_id,
      examName: s.exam?.name ?? "Exam",
      roll: s.roll,
      setIndex: s.set_index,
      score: s.score === null ? null : Number(s.score),
      status: s.status,
      reason: s.status_reason,
      studentLabel: student ? `${student.fullName} (${student.studentCode})` : null,
      hasStudent: !!s.student_id,
      scannedAt: s.scanned_at,
      deviceName: s.device?.name ?? null,
      kind: s.kind === "CQ" ? ("CQ" as const) : ("MCQ" as const),
    };
  });

  return (
    <div className="space-y-8">
      <DashboardPageHeader
        title="OMR Scanner"
        description="Pair the scanner app, see which exams it can scan, and fix sheets that could not be matched to a student."
      />

      <DevicePanel devices={devices} />

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-primary">Exams set up for OMR</h2>
        {(configRows ?? []).length === 0 ? (
          <p className="rounded-2xl border border-border/40 bg-white p-6 text-sm text-muted">
            No exam uses OMR yet. Open an exam and choose &quot;OMR sheet&quot; to add its answer key.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border/40 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-bg-soft text-left text-xs font-bold uppercase text-muted">
                <tr>
                  <th className="px-3 py-2">Exam</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Sheet</th>
                  <th className="px-3 py-2">Scanning</th>
                </tr>
              </thead>
              <tbody>
                {(configRows ?? []).map((c: any) => (
                  <tr key={c.exam_id} className="border-t border-border/40">
                    <td className="px-3 py-2">
                      <a href={`/teacher/exams/${c.exam_id}/omr`} className="font-semibold text-primary hover:underline">
                        {c.exam?.name ?? "Exam"}
                      </a>
                    </td>
                    <td className="px-3 py-2">{c.exam?.exam_date}</td>
                    <td className="px-3 py-2 text-xs">
                      {c.question_count} questions · {c.set_count > 1 ? `${c.set_count} sets` : "1 set"} · {c.roll_digits}-digit roll ·{" "}
                      <span className="font-mono">{c.sheet_code}</span>
                    </td>
                    <td className="px-3 py-2 text-xs font-bold">{c.scanning_open ? "Open" : "Closed"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-extrabold text-primary">Scans that need you</h2>
        <OmrScanList
          scans={scans}
          studentsByExam={studentsByExam}
          showExam
          emptyText="Nothing waiting. Every scan so far went into a student's result."
        />
      </section>
    </div>
  );
}
