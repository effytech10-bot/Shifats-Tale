"use client";
/**
 * A student's MCQ sheet question by question: what they marked, the right
 * answer and the bank's explanation. Chips narrow the list to wrong, blank or
 * right answers, so a student can go straight to what to practise.
 */
import React, { useState } from "react";
import { bnNum, OPTION_LABELS, type AnswerStatus, type ReviewRow } from "@/lib/results/insights";

type Filter = "ALL" | "WRONG" | "BLANK" | "CORRECT";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const STATUS: Record<AnswerStatus, { label: string; cls: string }> = {
  CORRECT: { label: "ঠিক", cls: "bg-success-soft text-success-ink" },
  WRONG: { label: "ভুল", cls: "bg-danger-soft text-danger-ink" },
  INVALID: { label: "একাধিক দাগ", cls: "bg-danger-soft text-danger-ink" },
  BLANK: { label: "ফাঁকা", cls: "bg-warning-soft text-warning-ink" },
  UNCOUNTED: { label: "গণনায় নেই", cls: "bg-sunken text-muted" },
};

const optionText = (v: number | null) => (v === null ? "–" : v === -1 ? "একাধিক" : OPTION_LABELS[v] ?? "–");

export function QuestionReview({ rows, showExplanations }: { rows: ReviewRow[]; showExplanations: boolean }) {
  const counted = rows.filter((r) => r.status !== "UNCOUNTED");
  const wrong = counted.filter((r) => r.status === "WRONG" || r.status === "INVALID");
  const blank = counted.filter((r) => r.status === "BLANK");
  const right = counted.filter((r) => r.status === "CORRECT");
  const [filter, setFilter] = useState<Filter>(wrong.length ? "WRONG" : "ALL");
  const list = filter === "WRONG" ? wrong : filter === "BLANK" ? blank : filter === "CORRECT" ? right : rows;

  const chips: { value: Filter; label: string; n: number }[] = [
    { value: "WRONG", label: "ভুল", n: wrong.length },
    { value: "BLANK", label: "ফাঁকা", n: blank.length },
    { value: "CORRECT", label: "ঠিক", n: right.length },
    { value: "ALL", label: "সব", n: rows.length },
  ];

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="কোন প্রশ্নগুলো দেখাবে" className="flex flex-wrap gap-2">
        {chips.map((c) => (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={filter === c.value}
            onClick={() => setFilter(c.value)}
            className={cx(
              "inline-flex min-h-12 items-center gap-1.5 rounded-full border px-4 text-[15px] font-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-9 sm:px-3 sm:text-sm",
              filter === c.value ? "border-primary bg-primary-soft text-primary" : "border-line-strong bg-card text-text hover:bg-sunken"
            )}
          >
            {c.label} <span className="text-muted">{bnNum(c.n)}</span>
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="rounded-xl bg-sunken px-4 py-6 text-center text-[15px] text-muted">
          {filter === "WRONG" ? "কোনো ভুল উত্তর নেই।" : filter === "BLANK" ? "কোনো প্রশ্ন ফাঁকা রাখা হয়নি।" : "এখানে কোনো প্রশ্ন নেই।"}
        </p>
      ) : (
        <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line">
          {list.map((r) => (
            <li key={r.no} className="flex gap-3 bg-card px-4 py-3">
              <span className="w-8 shrink-0 pt-0.5 text-right text-base font-bold text-primary">{bnNum(r.no)}.</span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cx("rounded-full px-2.5 py-0.5 text-sm font-semibold", STATUS[r.status].cls)}>{STATUS[r.status].label}</span>
                  <span className="text-[15px] text-text">
                    তুমি দিয়েছ <b>{optionText(r.given)}</b>
                    {r.status !== "CORRECT" && r.correct !== null && (
                      <>
                        {" "}
                        · সঠিক <b className="text-success">{optionText(r.correct)}</b>
                      </>
                    )}
                  </span>
                  {r.chapterName && (
                    <span className="text-sm text-muted">
                      · {r.chapterNo !== null && `${bnNum(r.chapterNo)}. `}
                      {r.chapterName}
                    </span>
                  )}
                </div>
                {r.questionText && <p className="line-clamp-3 text-[15px] leading-relaxed text-text">{r.questionText}</p>}
                {showExplanations && r.explanation && r.status !== "CORRECT" && (
                  <p className="rounded-lg bg-info-soft px-3 py-2 text-sm leading-relaxed text-info-ink">
                    <b>ব্যাখ্যা:</b> {r.explanation}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
