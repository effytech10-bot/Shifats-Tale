"use client";
/** "আমার পরীক্ষা ও রেজাল্ট": papers joined to exams, and each exam's results per student. */
import React, { useCallback, useEffect, useState } from "react";
import { ChevronRight, ClipboardList, FileText, Loader2, RefreshCw } from "lucide-react";
import { listQuestionSetPapersAction, type QuestionSetPaperRow } from "@/app/actions/question-sets";
import { toBn } from "../lib/layout";
import { PaperResultsView } from "./PaperResultsView";

interface Props {
  openId: string | null;
  setOpenId: (id: string | null) => void;
  onMake: () => void;
}

const fmtDate = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString("bn-BD", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }) : "";

export function ExamsView({ openId, setOpenId, onMake }: Props) {
  const [papers, setPapers] = useState<QuestionSetPaperRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const r = await listQuestionSetPapersAction();
    if (r.success) setPapers(r.data.papers);
    else setError(r.message);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!openId) void load();
  }, [openId, load]);

  if (openId) return <PaperResultsView examId={openId} onBack={() => setOpenId(null)} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-white p-3">
        <p className="text-sm font-bold text-text">পরীক্ষার সাথে যুক্ত প্রশ্নপত্র{papers ? ` · ${toBn(papers.length)}টা` : ""}</p>
        <button
          onClick={() => void load()}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-semibold hover:bg-bg-soft"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> রিফ্রেশ
        </button>
      </div>

      {error && <p className="rounded-xl bg-red-50 px-4 py-2 text-sm font-semibold text-red-600">{error}</p>}
      {!papers && !error && <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />}

      {papers && !papers.length && (
        <div className="rounded-2xl border border-dashed border-border bg-white p-10 text-center">
          <ClipboardList className="mx-auto mb-2 h-10 w-10 text-primary" />
          <p className="font-bold text-text">এখনো কোনো প্রশ্নপত্র পরীক্ষার সাথে যুক্ত হয়নি</p>
          <p className="mb-4 text-sm text-muted">
            সেট বানিয়ে &ldquo;যুক্ত করো ও স্ক্যান চালু করো&rdquo; চাপলে পরীক্ষাটা এখানে আসবে, আর অ্যাপে স্ক্যান করলে ছাত্রদের নম্বর এখানে দেখা যাবে।
          </p>
          <button onClick={onMake} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white">
            প্রশ্ন ব্যাংকে যাও
          </button>
        </div>
      )}

      {papers && papers.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-border bg-white">
          {papers.map((p) => (
            <button
              key={p.examId}
              onClick={() => setOpenId(p.examId)}
              className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-3 text-left last:border-b-0 hover:bg-bg-soft"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold text-text">
                  {p.title} <span className="font-normal text-muted">· {p.examName}</span>
                </span>
                <span className="block text-xs text-muted">
                  {[p.batchName, p.subject, p.className, `${toBn(p.questionCount)}টা প্রশ্ন`, `${toBn(p.setCount)}টা সেট`, fmtDate(p.examDate)]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-sm font-semibold text-text">
                <FileText className="h-4 w-4 text-muted" /> {toBn(p.applied)} জনের নম্বর এসেছে
              </span>
              {p.waiting > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">{toBn(p.waiting)}টা স্ক্যান দেখতে হবে</span>
              )}
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-bold ${p.scanningOpen ? "bg-emerald-100 text-emerald-800" : "bg-gray-100 text-gray-700"}`}
              >
                {p.scanningOpen ? "স্ক্যান চালু" : "স্ক্যান বন্ধ"}
              </span>
              <ChevronRight className="h-4 w-4 text-muted" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
