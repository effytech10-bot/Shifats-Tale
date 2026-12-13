"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, FileText, Loader2, Pencil, Printer, Save, Users } from "lucide-react";
import toast from "react-hot-toast";
import { saveCqStripConfigAction } from "@/app/actions/omr";
import type { RollOption } from "./omr-setup-form";

interface Props {
  examId: string;
  examStatus: string;
  /** The exam's total less the OMR sheet's MCQ full marks (the whole total with no OMR sheet). */
  cqFullMarks: number;
  hasMcqSheet: boolean;
  hasCqScans: boolean;
  defaultRollDigits: number;
  rollOptions: RollOption[];
  initial: { rollDigits: number; scanningOpen: boolean; stripCode: number } | null;
}

const BN = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
const bn = (n: number) => String(n).replace(/\d/g, (d) => BN[Number(d)]);

/**
 * CQ answer-script strips for an exam: a small slip with the student's roll
 * bubbles and the marks bubbles that the teacher fills after checking. The
 * phone reads roll and marks and writes the marks into the CQ part.
 */
export function CqStripForm({
  examId,
  examStatus,
  cqFullMarks,
  hasMcqSheet,
  hasCqScans,
  defaultRollDigits,
  rollOptions,
  initial,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [rollDigits, setRollDigits] = useState(initial?.rollDigits ?? defaultRollDigits);
  const [scanningOpen, setScanningOpen] = useState(initial?.scanningOpen ?? true);
  const [error, setError] = useState<string | null>(null);

  const digitsLocked = hasCqScans && !!initial;
  const current = rollOptions.find((o) => o.digits === rollDigits);

  const save = () => {
    setError(null);
    startTransition(async () => {
      const res = await saveCqStripConfigAction(examId, { rollDigits, scanningOpen });
      if (!res.success) {
        setError(res.message);
        toast.error(res.message);
        return;
      }
      toast.success(initial ? "CQ strip settings saved." : "CQ strips are on for this exam.");
      router.refresh();
    });
  };

  return (
    <div className="space-y-5 rounded-2xl border border-border/40 bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-primary">CQ খাতার স্ট্রিপ</h2>
          <p className="text-xs text-muted">
            A slip for each CQ answer script: the student bubbles the roll, you bubble the marks after checking, and the
            phone writes them into the CQ marks.
          </p>
        </div>
        {initial && (
          <span className="rounded-lg bg-bg-soft px-3 py-1 font-mono text-xs font-bold text-primary">
            Strip code {initial.stripCode} · কোড {bn(initial.stripCode)}
          </span>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-bg-soft p-3">
          <p className="text-xs font-bold uppercase text-muted">CQ full marks</p>
          <p className="text-xl font-extrabold text-primary">{cqFullMarks}</p>
          <p className="text-[11px] text-muted">
            {hasMcqSheet ? "Exam total less the OMR sheet's MCQ marks" : "The whole exam total (no OMR sheet)"}
          </p>
        </div>
        <div className="rounded-xl bg-bg-soft p-3">
          <p className="text-xs font-bold uppercase text-muted">Marks bubbles</p>
          <p className="text-sm font-semibold">Hundreds, tens, units and ½</p>
          <p className="text-[11px] text-muted">Strips with more than {cqFullMarks} are kept on hold</p>
        </div>
        <div className="rounded-xl bg-bg-soft p-3">
          <p className="text-xs font-bold uppercase text-muted">Per A4 page</p>
          <p className="text-sm font-semibold">4 strips, cut along the dashed lines</p>
          <p className="text-[11px] text-muted">Glue or staple one to each answer script</p>
        </div>
      </div>

      {cqFullMarks <= 0 && (
        <p className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">
          <AlertTriangle className="h-4 w-4" /> The OMR sheet already takes the whole total, so there are no CQ marks left
          to scan.
        </p>
      )}

      <div className="space-y-2">
        <p className="text-sm font-semibold">Roll digits on the strip</p>
        {digitsLocked && (
          <p className="text-xs text-muted">Strips of this exam were already scanned, so the roll digits are fixed.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {rollOptions.map((o) => (
            <button
              key={o.digits}
              type="button"
              disabled={digitsLocked}
              onClick={() => setRollDigits(o.digits)}
              className={`rounded-xl border px-4 py-2 text-sm font-bold ${
                rollDigits === o.digits ? "border-primary bg-primary text-white" : "border-border bg-white text-primary"
              } disabled:opacity-60`}
            >
              {o.digits} digits
              {o.collisions.length > 0 && <span className="ml-1 text-xs font-semibold opacity-80">· {o.collisions.length} clash</span>}
            </button>
          ))}
        </div>
        {current && current.collisions.length > 0 && (
          <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
            <p className="flex items-center gap-1 font-bold">
              <AlertTriangle className="h-4 w-4" /> These students would share a roll, so their strips can&apos;t be matched:
            </p>
            <ul className="mt-1 list-disc pl-5">
              {current.collisions.slice(0, 6).map((c) => (
                <li key={c.roll}>
                  {c.roll}: {c.students.map((s) => `${s.name} (${s.code})`).join(", ")}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={scanningOpen} onChange={(e) => setScanningOpen(e.target.checked)} />
        Scanning open (phones can send CQ strips for this exam)
      </label>

      {examStatus === "RESULT_PUBLISHED" && (
        <p className="text-xs text-amber-800">Results are published, so new strips are kept on hold until you withdraw them.</p>
      )}
      {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-white hover:bg-primary-dark disabled:opacity-60"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {initial ? "Save CQ strip settings" : "Turn on CQ strips"}
        </button>
        {initial && (
          <>
            <Link
              href={`/teacher/exams/${examId}/omr/cq-strip?mode=names`}
              className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-bold text-primary hover:bg-bg-soft"
            >
              <Users className="h-4 w-4" /> Print with names
            </Link>
            <Link
              href={`/teacher/exams/${examId}/omr/cq-strip?mode=blank`}
              className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-bold text-primary hover:bg-bg-soft"
            >
              <FileText className="h-4 w-4" /> Print blank
            </Link>
            <Link
              href={`/teacher/exams/${examId}/omr/cq-sticker`}
              className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-bold text-primary hover:bg-bg-soft"
            >
              <Pencil className="h-4 w-4" /> Print handwritten stickers
            </Link>
          </>
        )}
        {!initial && (
          <span className="inline-flex items-center gap-1 text-xs text-muted">
            <Printer className="h-3.5 w-3.5" /> Print links show once strips are on
          </span>
        )}
      </div>
    </div>
  );
}
