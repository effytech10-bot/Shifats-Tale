"use client";
/**
 * Joins the generated sets to one exam of a batch: the answer keys become the exam's OMR answer keys,
 * students answer on the exam's OMR sheet (roll + set + answers), the scanner app grades it and the
 * marks land in the exam's results, per student.
 */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Link2, Loader2, Printer, ScanLine, ClipboardList } from "lucide-react";
import {
  examRollOptionsAction,
  linkQuestionSetPaperAction,
  listLinkableExamsAction,
  questionSetPaperUploadAction,
  saveQuestionSetPaperKeyAction,
  type LinkableExam,
  type RollOptionInfo,
} from "@/app/actions/question-sets";
import { toBn } from "../lib/layout";
import type { ExamConfig, GeneratedSet } from "../lib/types";

const MAX_OMR_QUESTIONS = 100;

interface Props {
  sets: GeneratedSet[];
  cfg: ExamConfig;
  questionCount: number;
  /** the PDF of all sets and the answer key, made when needed */
  makePdf: () => Promise<Blob>;
  onOpenResults: (examId: string) => void;
}

export function LinkToExamPanel({ sets, cfg, questionCount, makePdf, onOpenResults }: Props) {
  const [exams, setExams] = useState<LinkableExam[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [examId, setExamId] = useState("");
  const [rolls, setRolls] = useState<{ students: number; options: RollOptionInfo[]; suggested: number | null } | null>(null);
  const [rollDigits, setRollDigits] = useState(3);
  const [marks, setMarks] = useState("1");
  const [negative, setNegative] = useState("0");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ examId: string; pdf: boolean; regraded: number } | null>(null);

  useEffect(() => {
    let live = true;
    listLinkableExamsAction().then((r) => {
      if (!live) return;
      if (r.success) setExams(r.data.exams);
      else setLoadError(r.message);
    });
    return () => {
      live = false;
    };
  }, []);

  const exam = exams?.find((e) => e.id === examId) ?? null;

  useEffect(() => {
    setRolls(null);
    if (!examId) return;
    let live = true;
    examRollOptionsAction(examId).then((r) => {
      if (!live || !r.success) return;
      setRolls(r.data);
      const current = exams?.find((e) => e.id === examId)?.omr?.rollDigits;
      setRollDigits(current ?? r.data.suggested ?? 3);
    });
    return () => {
      live = false;
    };
  }, [examId, exams]);

  // the OMR sheet has set bubbles ক খ গ ঘ and room for 100 questions
  const problems: string[] = [];
  if (sets.length > 4) problems.push("OMR শিটে সর্বোচ্চ ৪টা সেট (ক, খ, গ, ঘ) থাকে। সেট ৪টা বা কম করে আবার বানাও।");
  if (sets.length > 1 && cfg.setLabels !== "bn") problems.push("OMR শিটের সেট কোড ক, খ, গ, ঘ। “সেটের নাম” ক, খ, গ, ঘ বেছে আবার বানাও।");
  if (questionCount > MAX_OMR_QUESTIONS) problems.push(`OMR শিটে সর্বোচ্চ ${toBn(MAX_OMR_QUESTIONS)}টা প্রশ্ন থাকে।`);
  if (sets.every((s) => s.answers.every((a) => !a))) problems.push("কোনো প্রশ্নের উত্তর দেওয়া নেই। আগে ২ নম্বর ধাপে উত্তর দাও।");

  const marksNum = Number(marks);
  const negativeNum = Number(negative);
  const fullMarks = questionCount * marksNum;
  const overTotal = !!exam && Number.isFinite(fullMarks) && fullMarks > exam.totalMarks;
  const sheetLocked = !!exam?.omr && exam.omr.scans > 0;
  const lockedMismatch =
    sheetLocked &&
    !!exam?.omr &&
    (exam.omr.questionCount !== questionCount || exam.omr.setCount !== sets.length || exam.omr.rollDigits !== rollDigits);
  const chosenRoll = rolls?.options.find((o) => o.digits === rollDigits);

  const link = async () => {
    if (!exam || busy || problems.length) return;
    setError(null);
    setBusy("পরীক্ষার সাথে যুক্ত করছি...");
    try {
      const r = await linkQuestionSetPaperAction({
        examId: exam.id,
        title: cfg.title || "প্রশ্নপত্র",
        institution: cfg.institution,
        subject: cfg.subject,
        className: cfg.className,
        answerKeys: sets.map((s) => s.answers),
        rollDigits,
        marksPerQuestion: marksNum,
        negativeMarks: negativeNum,
      });
      if (!r.success) throw new Error(r.message);
      // keep the printed paper online too, so it can be downloaded again later
      setBusy("PDF বানিয়ে রাখছি...");
      let pdf = false;
      try {
        const blob = await makePdf();
        const up = await questionSetPaperUploadAction(exam.id);
        if (up.success) {
          const res = await fetch(up.data.url, { method: "PUT", body: blob, headers: { "Content-Type": "application/pdf" } });
          if (res.ok) pdf = (await saveQuestionSetPaperKeyAction(exam.id, up.data.key)).success;
        }
      } catch (e) {
        console.error("question sets: PDF upload failed", e);
      }
      setDone({ examId: exam.id, pdf, regraded: r.data.regraded });
    } catch (e) {
      setError(e instanceof Error ? e.message : "যুক্ত করা যায়নি।");
    } finally {
      setBusy(null);
    }
  };

  if (done) {
    return (
      <div className="space-y-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-3">
        <p className="flex items-center gap-2 text-sm font-bold text-emerald-800">
          <CheckCircle2 className="h-4 w-4" /> {exam?.name ?? "পরীক্ষা"}-এর সাথে যুক্ত হয়েছে, স্ক্যান চালু।
        </p>
        <p className="text-xs text-emerald-900">
          প্রশ্নপত্রের সাথে প্রতিটা ছাত্রকে এই পরীক্ষার OMR শিট দাও। ছাত্র শিটে রোল ({toBn(rollDigits)} ডিজিট), সেট কোড আর উত্তর দাগাবে; অ্যাপে
          স্ক্যান করলে নম্বর রোল মিলিয়ে ছাত্রের রেজাল্টে চলে যাবে।
          {done.regraded > 0 && ` আগে আসা ${toBn(done.regraded)}টা স্ক্যান নতুন উত্তরে আবার মিলানো হয়েছে।`}
          {!done.pdf && " (PDF অনলাইনে রাখা যায়নি, উপরের বোতাম থেকে নামিয়ে রাখো।)"}
        </p>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/teacher/exams/${done.examId}/omr/sheet`}
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-white"
          >
            <Printer className="h-4 w-4" /> OMR শিট প্রিন্ট
          </Link>
          <Link
            href={`/teacher/exams/${done.examId}/omr`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-sm font-bold"
          >
            <ScanLine className="h-4 w-4" /> স্ক্যান ও উত্তর ঠিক করা
          </Link>
          <button
            onClick={() => onOpenResults(done.examId)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-sm font-bold"
          >
            <ClipboardList className="h-4 w-4" /> ছাত্রদের রেজাল্ট
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-3">
      <div>
        <p className="flex items-center gap-2 text-sm font-bold text-text">
          <Link2 className="h-4 w-4" /> পরীক্ষার সাথে যুক্ত করো (OMR অ্যাপে স্ক্যান)
        </p>
        <p className="text-xs text-muted">
          সেটগুলোর উত্তরমালা পরীক্ষার OMR উত্তর হিসেবে বসবে। ছাত্ররা OMR শিটে দাগাবে, অ্যাপ স্ক্যান করলে নম্বর রোল ধরে ছাত্রের রেজাল্টে যাবে।
        </p>
      </div>

      {problems.length > 0 ? (
        <div className="space-y-1">
          {problems.map((p) => (
            <p key={p} className="flex items-start gap-2 text-sm font-semibold text-amber-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {p}
            </p>
          ))}
        </div>
      ) : loadError ? (
        <p className="text-sm font-semibold text-red-600">{loadError}</p>
      ) : !exams ? (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> পরীক্ষার তালিকা আনছি...
        </p>
      ) : exams.length === 0 ? (
        <p className="text-sm text-muted">
          কোনো পরীক্ষা নেই। আগে{" "}
          <Link href="/teacher/exams" className="font-bold text-primary underline">
            Exams
          </Link>{" "}
          পাতায় ব্যাচের জন্য একটা পরীক্ষা বানাও।
        </p>
      ) : (
        <>
          <label className="grid gap-1 text-xs font-bold text-muted">
            কোন পরীক্ষা
            <select
              value={examId}
              onChange={(e) => setExamId(e.target.value)}
              className="w-full rounded-lg border border-border bg-white px-2 py-2 text-sm text-text"
            >
              <option value="">বেছে নাও...</option>
              {exams.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} · {e.batchName}
                  {e.subjectName ? ` · ${e.subjectName}` : ""} · {e.examDate}
                  {e.hasPaper ? " · (আগের প্রশ্নপত্র আছে)" : e.omr ? " · (OMR সেটিং আছে)" : ""}
                </option>
              ))}
            </select>
          </label>

          {exam && (
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="grid gap-1 text-xs font-bold text-muted">
                রোল কয় ডিজিট
                <select
                  value={rollDigits}
                  disabled={sheetLocked}
                  onChange={(e) => setRollDigits(Number(e.target.value))}
                  className="w-full rounded-lg border border-border bg-white px-2 py-2 text-sm text-text"
                >
                  {[3, 4, 5].map((d) => {
                    const o = rolls?.options.find((x) => x.digits === d);
                    return (
                      <option key={d} value={d}>
                        {toBn(d)} ডিজিট{o ? (o.clashes ? ` · ${toBn(o.clashes)}টা রোল মিলে যায়` : " · সব রোল আলাদা") : ""}
                      </option>
                    );
                  })}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-bold text-muted">
                প্রতি প্রশ্নে নম্বর
                <input
                  type="number"
                  min={0.25}
                  step={0.25}
                  value={marks}
                  onChange={(e) => setMarks(e.target.value)}
                  className="w-full rounded-lg border border-border bg-white px-2 py-2 text-sm text-text"
                />
              </label>
              <label className="grid gap-1 text-xs font-bold text-muted">
                ভুলে কাটা যাবে
                <input
                  type="number"
                  min={0}
                  step={0.25}
                  value={negative}
                  onChange={(e) => setNegative(e.target.value)}
                  className="w-full rounded-lg border border-border bg-white px-2 py-2 text-sm text-text"
                />
              </label>
            </div>
          )}

          {exam && (
            <div className="space-y-1 text-xs">
              <p className="text-muted">
                ব্যাচে {rolls ? toBn(rolls.students) : "…"} জন ছাত্র · রোল = ছাত্র আইডির শেষ {toBn(rollDigits)} ডিজিট · মোট{" "}
                {toBn(Number.isFinite(fullMarks) ? fullMarks : 0)} নম্বর (পরীক্ষার পূর্ণমান {toBn(exam.totalMarks)})
              </p>
              {chosenRoll && chosenRoll.clashes > 0 && (
                <p className="font-semibold text-amber-700">
                  {toBn(rollDigits)} ডিজিটে {toBn(chosenRoll.clashes)}টা রোল একাধিক ছাত্রের সাথে মিলে যায়; ওদের স্ক্যান কারো রেজাল্টে যাবে না।
                  {rolls?.suggested && rolls.suggested !== rollDigits ? ` ${toBn(rolls.suggested)} ডিজিট বেছে নাও।` : ""}
                </p>
              )}
              {chosenRoll && chosenRoll.noRoll > 0 && (
                <p className="font-semibold text-amber-700">{toBn(chosenRoll.noRoll)} জন ছাত্রের আইডিতে যথেষ্ট সংখ্যা নেই, ওদের রোল হবে না।</p>
              )}
              {overTotal && (
                <p className="font-semibold text-red-600">
                  {toBn(questionCount)} প্রশ্ন × {toBn(marksNum)} = {toBn(fullMarks)}, পরীক্ষার পূর্ণমান {toBn(exam.totalMarks)}-এর বেশি। প্রতি প্রশ্নের নম্বর কমাও বা
                  পরীক্ষার পূর্ণমান বাড়াও।
                </p>
              )}
              {lockedMismatch && (
                <p className="font-semibold text-red-600">
                  এই পরীক্ষার স্ক্যান আগেই এসে গেছে, তাই প্রশ্নসংখ্যা, সেট আর রোলের ডিজিট বদলানো যাবে না (এখন {toBn(exam.omr!.questionCount)} প্রশ্ন,{" "}
                  {toBn(exam.omr!.setCount)} সেট)।
                </p>
              )}
              {exam.hasPaper && !lockedMismatch && <p className="font-semibold text-amber-700">এই পরীক্ষার আগের প্রশ্নপত্রের উত্তরমালা এটা দিয়ে বদলে যাবে।</p>}
            </div>
          )}

          <button
            disabled={!exam || !!busy || overTotal || lockedMismatch || !(marksNum > 0) || !(negativeNum >= 0)}
            onClick={link}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
            {busy ?? "যুক্ত করো ও স্ক্যান চালু করো"}
          </button>
        </>
      )}
      {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
    </div>
  );
}
