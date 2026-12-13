/**
 * One student's results over many exams: the summary, the trend, chapters
 * across exams and the list of exams with total, MCQ and CQ. The student's
 * own results page and the teacher's page for a student both use it; only
 * the wording ("you" or the student's name) and the links differ.
 */
import React from "react";
import Link from "next/link";
import { ChevronRight, Download, TrendingDown, TrendingUp, Minus } from "lucide-react";
import type { StudentExamResult } from "@/lib/results/data";
import { bnMark, bnNum, mergeChapterStats, trendDirection, trendPoints, type ChapterStat } from "@/lib/results/insights";
import { bnDate, Card, ChapterBars, cx, EXAM_TYPE_BN, MarkParts, Pill, SectionTitle, Stat, TrendChart } from "./result-ui";

export interface OverviewProps {
  results: StudentExamResult[];
  /** "you" on the student's own page, the student's name on the teacher's */
  who: "student" | "teacher";
  detailHref: (r: StudentExamResult) => string | null;
  pdfHref?: (r: StudentExamResult) => string | null;
}

export function summarize(results: StudentExamResult[]) {
  const sat = results.filter((r) => r.attendance === "PRESENT" && r.obtained !== null);
  const absent = results.filter((r) => r.attendance === "ABSENT").length;
  const passed = sat.filter((r) => r.passed === true).length;
  const failed = sat.filter((r) => r.passed === false).length;
  const percents = sat.filter((r) => r.totalMarks > 0).map((r) => ((r.obtained as number) / r.totalMarks) * 100);
  const average = percents.length ? Math.round((percents.reduce((s, p) => s + p, 0) / percents.length) * 10) / 10 : null;
  const points = trendPoints(
    results.map((r) => ({ examId: r.examId, name: r.name, date: r.examDate, totalMarks: r.totalMarks, obtained: r.obtained, absent: r.attendance !== "PRESENT" }))
  );
  const chapters: ChapterStat[] = mergeChapterStats(results.map((r) => r.review?.chapters ?? []));
  return { sat: sat.length, absent, passed, failed, average, points, direction: trendDirection(points), chapters };
}

export function ResultsSummary({ results, who }: { results: StudentExamResult[]; who: "student" | "teacher" }) {
  const s = summarize(results);
  const dir = s.direction;
  const DirIcon = dir === "up" ? TrendingUp : dir === "down" ? TrendingDown : Minus;
  const dirText =
    dir === "up"
      ? who === "student" ? "শেষ কয়েকটা পরীক্ষায় তোমার নম্বর বাড়ছে।" : "শেষ কয়েকটা পরীক্ষায় নম্বর বাড়ছে।"
      : dir === "down"
        ? who === "student" ? "শেষ কয়েকটা পরীক্ষায় তোমার নম্বর কমছে।" : "শেষ কয়েকটা পরীক্ষায় নম্বর কমছে।"
        : "শেষ কয়েকটা পরীক্ষায় নম্বর প্রায় একই আছে।";
  const weak = s.chapters.filter((c) => c.percent < 50);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="গড় নম্বর" value={s.average === null ? "–" : `${bnNum(s.average)}%`} sub="সব পরীক্ষার শতকরা গড়" />
        <Stat label={who === "student" ? "পরীক্ষা দিয়েছ" : "পরীক্ষা দিয়েছে"} value={bnNum(s.sat)} sub={s.absent ? `অনুপস্থিত ${bnNum(s.absent)}টায়` : undefined} />
        <Stat label="পাস" value={bnNum(s.passed)} tone={s.passed ? "success" : undefined} />
        <Stat label="ফেল" value={bnNum(s.failed)} tone={s.failed ? "danger" : undefined} />
      </div>

      {s.points.length >= 2 && (
        <Card className="space-y-3 p-5 sm:p-6">
          <SectionTitle title="সময়ের সাথে নম্বর" hint="প্রতিটা পরীক্ষার নম্বর, মোট নম্বরের শতকরা হিসাবে। পুরনো বাঁয়ে, নতুন ডানে।" />
          <p className={cx("flex items-center gap-2 text-[15px] font-medium", dir === "up" ? "text-success" : dir === "down" ? "text-danger" : "text-text")}>
            <DirIcon className="h-5 w-5" aria-hidden />
            {dirText}
          </p>
          <TrendChart points={s.points.slice(-12)} />
        </Card>
      )}

      {s.chapters.length > 0 && (
        <Card className="space-y-4 p-5 sm:p-6">
          <SectionTitle
            title="অধ্যায় ধরে, সব পরীক্ষা মিলিয়ে"
            hint={
              weak.length
                ? `${bnNum(weak.length)}টা অধ্যায়ে অর্ধেকের কম ঠিক হয়েছে। সেগুলো সবার উপরে।`
                : "শুধু প্রশ্নব্যাংক থেকে বানানো আর অ্যাপে স্ক্যান করা MCQ থেকে হিসাব।"
            }
          />
          <ChapterBars chapters={s.chapters} limit={8} />
          {s.chapters.length > 8 && <p className="text-sm text-muted">আরও {bnNum(s.chapters.length - 8)}টা অধ্যায় ভালো অবস্থায় আছে, সেগুলো এখানে দেখানো হয়নি।</p>}
        </Card>
      )}
    </div>
  );
}

export function ResultsList({ results, detailHref, pdfHref }: Omit<OverviewProps, "who">) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-card">
      {results.map((r) => {
        const href = detailHref(r);
        const pdf = pdfHref?.(r) ?? null;
        const percent = r.obtained !== null && r.totalMarks > 0 ? Math.round((r.obtained / r.totalMarks) * 100) : null;
        const body = (
          <div className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold text-text">{r.name}</span>
                {r.status !== "RESULT_PUBLISHED" && <Pill tone="warning">ফল এখনো প্রকাশ হয়নি</Pill>}
              </div>
              <p className="mt-0.5 text-sm text-muted">
                {EXAM_TYPE_BN[r.examType] ?? r.examType} · {bnDate(r.examDate)} · {r.batchName}
              </p>
              {r.attendance === "PRESENT" && (r.mcq !== null || r.cq !== null) && (
                <div className="mt-1">
                  <MarkParts mcq={r.mcq} cq={r.cq} partFull={r.figures?.partFullMarks ?? null} compact />
                </div>
              )}
            </div>
            <div className="shrink-0 text-right">
              {r.attendance === "ABSENT" ? (
                <Pill tone="neutral">অনুপস্থিত</Pill>
              ) : r.attendance === "NOT_RECORDED" || r.obtained === null ? (
                <span className="text-sm text-muted">নম্বর নেই</span>
              ) : (
                <>
                  <div className="text-lg font-bold leading-tight">
                    <span className={r.passed === false ? "text-danger" : "text-text"}>{bnMark(r.obtained)}</span>
                    <span className="text-sm font-normal text-muted">/{bnMark(r.totalMarks)}</span>
                  </div>
                  <div className="mt-0.5 text-sm text-muted">
                    {percent !== null && `${bnNum(percent)}%`}
                    {r.grade && ` · ${r.grade}`}
                    {r.rank !== null && ` · মেধা ${bnNum(r.rank)}`}
                  </div>
                </>
              )}
            </div>
            {href && <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden />}
          </div>
        );
        return (
          <li key={r.examId} className="relative">
            {href ? (
              <Link href={href} className="block transition-colors duration-150 ease-out hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
                {body}
              </Link>
            ) : (
              body
            )}
            {pdf && (
              <div className="px-4 pb-3 sm:px-5">
                <a href={pdf} className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
                  <Download className="h-4 w-4" aria-hidden />
                  PDF
                </a>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
