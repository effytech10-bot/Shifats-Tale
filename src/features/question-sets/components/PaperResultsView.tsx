"use client";
/** One exam's results from the scanner app: every active student of the batch, with roll, set and marks. */
import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, FileDown, Loader2, Printer, RefreshCw, ScanLine } from "lucide-react";
import { questionSetPaperDownloadAction, questionSetResultsAction, type PaperResults } from "@/app/actions/question-sets";
import { toBn } from "../lib/layout";
import { download } from "../lib/output";
import { SET_LABELS } from "@/lib/question-sets/link";
import { resultsCsv } from "@/lib/question-sets/results";

const REASON: Record<string, string> = {
  NO_STUDENT: "এই রোলের কোনো সক্রিয় ছাত্র নেই",
  AMBIGUOUS_ROLL: "রোলটা একাধিক ছাত্রের সাথে মিলে",
  NO_ANSWER_KEY: "এই সেটের উত্তরমালা নেই (সেট কোড দাগানো হয়নি?)",
  RESULTS_PUBLISHED: "রেজাল্ট প্রকাশিত, তাই বসানো হয়নি",
  NEWER_SCAN_EXISTS: "এই ছাত্রের নতুন স্ক্যান আগেই বসেছে",
  REPLACED_BY_NEWER_SCAN: "পরে আবার স্ক্যান হয়েছে",
  APPLY_FAILED: "রেজাল্টে লেখা যায়নি",
};

export function PaperResultsView({ examId, onBack }: { examId: string; onBack: () => void }) {
  const [data, setData] = useState<PaperResults | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const r = await questionSetResultsAction(examId);
    if (r.success) setData(r.data);
    else setError(r.message);
    setLoading(false);
  }, [examId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openPdf = async () => {
    setPdfBusy(true);
    const r = await questionSetPaperDownloadAction(examId);
    setPdfBusy(false);
    if (r.success) window.open(r.data.url, "_blank", "noopener");
    else setError(r.message);
  };

  const scanned = data?.students.filter((s) => s.scannedAt) ?? [];
  const setLabel = (i: number | null) => (i === null ? "" : data && data.setCount > 1 ? SET_LABELS[i] ?? String(i + 1) : "");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-white p-3">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-semibold hover:bg-bg-soft">
          <ArrowLeft className="h-4 w-4" /> সব পরীক্ষা
        </button>
        {data && (
          <p className="text-sm font-bold text-text">
            {data.title} · {data.examName}
          </p>
        )}
        <button
          onClick={() => void load()}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-semibold hover:bg-bg-soft"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> রিফ্রেশ
        </button>
      </div>

      {error && <p className="rounded-xl bg-red-50 px-4 py-2 text-sm font-semibold text-red-600">{error}</p>}
      {!data && !error && <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />}

      {data && (
        <>
          <div className="flex flex-wrap gap-2 rounded-2xl border border-border bg-white p-3">
            <Link
              href={`/teacher/exams/${examId}/omr/sheet`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-white"
            >
              <Printer className="h-4 w-4" /> OMR শিট প্রিন্ট
            </Link>
            {data.hasPdf && (
              <button
                onClick={openPdf}
                disabled={pdfBusy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-bold hover:bg-bg-soft"
              >
                {pdfBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />} প্রশ্নপত্রের PDF
              </button>
            )}
            <Link
              href={`/teacher/exams/${examId}/omr`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-bold hover:bg-bg-soft"
            >
              <ScanLine className="h-4 w-4" /> স্ক্যান ও উত্তরমালা ঠিক করা
            </Link>
            <button
              onClick={() =>
                download(new Blob([resultsCsv(data)], { type: "text/csv;charset=utf-8" }), `${data.examName.replace(/[\\/:*?"<>|]+/g, " ")} - results.csv`)
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-bold hover:bg-bg-soft"
            >
              <Download className="h-4 w-4" /> Excel (CSV)
            </button>
          </div>

          <p className="rounded-xl bg-white px-3 py-2 text-sm text-muted">
            {toBn(data.questionCount)}টা প্রশ্ন · {toBn(data.setCount)}টা সেট · রোল {toBn(data.rollDigits)} ডিজিট · প্রতি প্রশ্নে {toBn(data.marksPerQuestion)}
            {data.negativeMarks > 0 ? `, ভুলে −${toBn(data.negativeMarks)}` : ""} · পূর্ণমান {toBn(data.totalMarks)} · {toBn(scanned.length)}/
            {toBn(data.students.length)} জনের নম্বর এসেছে · {data.scanningOpen ? "স্ক্যান চালু" : "স্ক্যান বন্ধ"}
          </p>

          {data.waiting.length > 0 && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm">
              <p className="font-bold text-amber-800">{toBn(data.waiting.length)}টা স্ক্যান কারো রেজাল্টে বসেনি</p>
              <ul className="mt-1 space-y-0.5 text-amber-900">
                {data.waiting.slice(0, 20).map((w, i) => (
                  <li key={i}>
                    রোল {w.roll}: {(w.reason && REASON[w.reason]) || w.reason || w.status}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-amber-800">&ldquo;স্ক্যান ও উত্তরমালা ঠিক করা&rdquo; পাতায় এগুলো ঠিক ছাত্রের নামে বসানো যায়।</p>
            </div>
          )}

          <div className="overflow-x-auto rounded-2xl border border-border bg-white">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-bg-soft text-left text-xs font-bold text-muted">
                <tr>
                  <th className="px-3 py-2">রোল</th>
                  <th className="px-3 py-2">ছাত্র</th>
                  <th className="px-3 py-2">সেট</th>
                  <th className="px-3 py-2">সঠিক</th>
                  <th className="px-3 py-2">ভুল</th>
                  <th className="px-3 py-2">ফাঁকা</th>
                  <th className="px-3 py-2">নম্বর</th>
                  <th className="px-3 py-2">গ্রেড</th>
                </tr>
              </thead>
              <tbody>
                {data.students.map((s) => (
                  <tr key={s.studentId} className="border-t border-border">
                    <td className="px-3 py-2 font-mono font-bold">{s.roll ?? "—"}</td>
                    <td className="px-3 py-2">
                      <span className="block font-semibold text-text">{s.name}</span>
                      <span className="block text-xs text-muted">{s.studentCode}</span>
                    </td>
                    {s.scannedAt ? (
                      <>
                        <td className="px-3 py-2">{setLabel(s.setIndex)}</td>
                        <td className="px-3 py-2 text-emerald-700">{s.correct ?? ""}</td>
                        <td className="px-3 py-2 text-red-600">{s.wrong ?? ""}</td>
                        <td className="px-3 py-2">{s.blank ?? ""}</td>
                        <td className="px-3 py-2 font-bold">{s.obtained ?? ""}</td>
                        <td className="px-3 py-2">{s.grade ?? ""}</td>
                      </>
                    ) : (
                      <td colSpan={6} className="px-3 py-2 text-xs text-muted">
                        এখনো স্ক্যান হয়নি
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
