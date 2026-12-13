"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { applyScanAction, assignScanAction, discardScanAction } from "@/app/actions/omr";

export interface ScanRow {
  id: string;
  examId: string;
  examName: string;
  roll: string;
  setIndex: number | null;
  score: number | null;
  status: "APPLIED" | "UNMATCHED" | "HELD" | "DISCARDED";
  reason: string | null;
  studentLabel: string | null;
  hasStudent: boolean;
  scannedAt: string;
  deviceName: string | null;
  /** MCQ = an OMR answer sheet, CQ = a CQ answer-script strip (score = marks read). */
  kind?: "MCQ" | "CQ";
}

const SET_LABELS = ["ক", "খ", "গ", "ঘ"];

const REASON_TEXT: Record<string, string> = {
  NO_STUDENT: "No active student in the batch has this roll",
  AMBIGUOUS_ROLL: "More than one student has this roll",
  NO_ANSWER_KEY: "No answer key for this set yet",
  RESULTS_PUBLISHED: "Results were already published",
  NEWER_SCAN_EXISTS:
    "A newer scan of this roll is in the result. A rescan? Discard this one. Another student's sheet? Choose that student.",
  REPLACED_BY_NEWER_SCAN:
    "Replaced by a newer scan of this roll. A rescan? Discard this one. Another student's sheet? Choose that student.",
  OVER_TOTAL: "MCQ + the student's CQ marks would pass the exam total; check the CQ marks, then use this scan",
  OVER_CQ_FULL: "The marks read are more than this exam's CQ full marks; check the strip, then fix the mark on the results sheet",
  APPLY_FAILED: "Could not write the result",
};

const STATUS_STYLE: Record<ScanRow["status"], string> = {
  APPLIED: "bg-emerald-50 text-emerald-700",
  UNMATCHED: "bg-red-50 text-red-700",
  HELD: "bg-amber-50 text-amber-800",
  DISCARDED: "bg-gray-100 text-gray-500",
};

const STATUS_TEXT: Record<ScanRow["status"], string> = {
  APPLIED: "In result",
  UNMATCHED: "Needs a student",
  HELD: "On hold",
  DISCARDED: "Discarded",
};

function Row({
  scan,
  students,
  showExam,
}: {
  scan: ScanRow;
  students: Array<{ id: string; label: string }>;
  showExam: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [studentId, setStudentId] = useState("");

  const run = (fn: () => Promise<{ success: boolean; message?: string }>, done: string) =>
    start(async () => {
      const res = await fn();
      if (!res.success) toast.error(res.message ?? "Something went wrong.");
      else {
        toast.success(done);
        router.refresh();
      }
    });

  return (
    <tr className="border-t border-border/40 align-top">
      {showExam && (
        <td className="px-3 py-2">
          <Link href={`/teacher/exams/${scan.examId}/omr`} className="font-semibold text-primary hover:underline">
            {scan.examName}
          </Link>
        </td>
      )}
      <td className="px-3 py-2 font-mono font-bold">{scan.roll}</td>
      <td className="px-3 py-2">
        {scan.kind === "CQ" ? (
          <span title="CQ answer-script strip" className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-pink-50 text-pink-700">
            CQ strip
          </span>
        ) : scan.setIndex === null ? (
          "-"
        ) : (
          SET_LABELS[scan.setIndex]
        )}
      </td>
      <td className="px-3 py-2">{scan.score === null ? "-" : scan.score}</td>
      <td className="px-3 py-2">
        <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${STATUS_STYLE[scan.status]}`}>{STATUS_TEXT[scan.status]}</span>
        {scan.reason && (
          <p className="mt-1 text-xs text-muted">
            {scan.kind === "CQ" && scan.reason === "OVER_TOTAL"
              ? "CQ + the student's MCQ marks would pass the exam total; check the MCQ marks, then use this strip"
              : REASON_TEXT[scan.reason] ?? scan.reason}
          </p>
        )}
      </td>
      <td className="px-3 py-2 text-xs">{scan.studentLabel ?? "-"}</td>
      <td className="px-3 py-2 text-xs text-muted">
        {new Date(scan.scannedAt).toLocaleString()}
        {scan.deviceName && <p>{scan.deviceName}</p>}
      </td>
      <td className="px-3 py-2">
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
        ) : (
          <div className="flex flex-col gap-1">
            {scan.status !== "APPLIED" && students.length > 0 && (
              <div className="flex gap-1">
                <select
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="max-w-[180px] rounded-lg border border-border px-2 py-1 text-xs"
                >
                  <option value="">Choose student…</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!studentId}
                  onClick={() => run(() => assignScanAction(scan.id, studentId), "Written into the student's result.")}
                  className="rounded-lg bg-primary px-2 py-1 text-xs font-bold text-white disabled:opacity-50"
                >
                  Use
                </button>
              </div>
            )}
            {scan.status === "HELD" && scan.hasStudent && scan.reason !== "RESULTS_PUBLISHED" && (
              <button
                type="button"
                onClick={() => run(() => applyScanAction(scan.id), "Written into the student's result.")}
                className="rounded-lg bg-bg-soft px-2 py-1 text-xs font-bold text-primary"
              >
                Use this scan
              </button>
            )}
            {scan.status !== "APPLIED" && (
              <button
                type="button"
                onClick={() => run(() => discardScanAction(scan.id), "Scan discarded.")}
                className="rounded-lg px-2 py-1 text-left text-xs font-semibold text-red-600 hover:underline"
              >
                Discard
              </button>
            )}
          </div>
        )}
      </td>
    </tr>
  );
}

/**
 * Scans sent by the phones. On an exam's page `students` is that batch; on
 * the OMR overview (several exams) pass studentsByExam instead.
 */
export function OmrScanList({
  scans,
  students = [],
  studentsByExam,
  emptyText,
  showExam = false,
}: {
  scans: ScanRow[];
  students?: Array<{ id: string; label: string }>;
  studentsByExam?: Record<string, Array<{ id: string; label: string }>>;
  emptyText: string;
  showExam?: boolean;
}) {
  if (scans.length === 0) {
    return <p className="rounded-2xl border border-border/40 bg-white p-6 text-sm text-muted">{emptyText}</p>;
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-border/40 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-bg-soft text-left text-xs font-bold uppercase text-muted">
          <tr>
            {showExam && <th className="px-3 py-2">Exam</th>}
            <th className="px-3 py-2">Roll</th>
            <th className="px-3 py-2">Set</th>
            <th className="px-3 py-2">Score</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">Student</th>
            <th className="px-3 py-2">Scanned</th>
            <th className="px-3 py-2">Fix</th>
          </tr>
        </thead>
        <tbody>
          {scans.map((s) => (
            <Row key={s.id} scan={s} students={studentsByExam?.[s.examId] ?? students} showExam={showExam} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
