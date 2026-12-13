"use client";
import React from "react";
import { Pencil } from "lucide-react";
import { PartImage } from "../PartImage";
import { DifficultyBadge } from "./LabelsPicker";
import { toBn } from "../../lib/layout";
import { ANSWER_LETTERS, QTYPE_LABEL, chapterLabel, type BankCard, type BankQuestion, type Taxonomy } from "@/lib/question-bank/model";

interface Props {
  card: BankCard;
  taxonomy: Taxonomy | null;
  selected: boolean;
  onToggle: (on: boolean) => void;
  onEdit: (q: BankQuestion) => void;
}

/** One card on the bank page: a single question, or a passage with its questions. */
export function QuestionCard({ card, taxonomy, selected, onToggle, onEdit }: Props) {
  const first = card.questions[0];
  return (
    <div className={`flex gap-2 rounded-xl border p-3 ${selected ? "border-primary bg-primary/5" : "border-border bg-white"}`}>
      <input
        type="checkbox"
        checked={selected}
        onChange={(e) => onToggle(e.target.checked)}
        aria-label="বাছাই করো"
        className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-primary)]"
      />
      <div className="min-w-0 flex-1 space-y-2 overflow-hidden">
        <p className="text-[11px] font-semibold text-muted">
          {[placeText(taxonomy, first), card.sourceName].filter(Boolean).join(" · ")}
        </p>
        {card.kind === "group" && (
          <div className="space-y-1 rounded-lg bg-orange-50/60 p-2">
            <p className="text-[11px] font-bold text-orange-700">উদ্দীপক + {toBn(card.questions.length)}টা প্রশ্ন</p>
            {card.stimulus?.parts.map((p, i) => <PartImage key={i} part={p} className="max-h-48 object-contain object-left" />)}
            {card.stimulus?.bodyText && <p className="whitespace-pre-wrap text-sm">{card.stimulus.bodyText}</p>}
          </div>
        )}
        {card.questions.map((q) => (
          <QuestionRow key={q.id} q={q} onEdit={() => onEdit(q)} />
        ))}
      </div>
    </div>
  );
}

function QuestionRow({ q, onEdit }: { q: BankQuestion; onEdit: () => void }) {
  return (
    <div className="space-y-1 border-t border-border/60 pt-2 first:border-0 first:pt-0">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          {q.parts.map((p, i) => (
            <PartImage key={i} part={p} />
          ))}
          {!q.parts.length && <QuestionText q={q} />}
        </div>
        <button type="button" onClick={onEdit} aria-label="প্রশ্নটা ঠিক করো" className="shrink-0 rounded-lg border border-border p-1.5 hover:bg-bg-soft">
          <Pencil className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full bg-bg-soft px-2 py-0.5 text-[11px] font-bold text-text">{QTYPE_LABEL[q.qtype]}</span>
        {q.qtype !== "CQ" && (
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${q.answer !== null ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"}`}>
            {q.answer !== null ? `উত্তর ${ANSWER_LETTERS[q.answer]}` : "উত্তর নেই"}
          </span>
        )}
        {q.status === "DRAFT" && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">খসড়া</span>}
        <DifficultyBadge value={q.difficulty} />
        {q.boardName && (
          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700">
            {q.boardName}
            {q.boardYear ? ` ${toBn(q.boardYear)}` : ""}
          </span>
        )}
        {q.tags.map((t) => (
          <span key={t} className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">
            {t}
          </span>
        ))}
        {q.timesAnswered > 0 && (
          <span className="text-[11px] text-muted">
            {toBn(q.timesAnswered)} জন উত্তর দিয়েছে, ঠিক {toBn(Math.round((q.timesCorrect / q.timesAnswered) * 100))}%
          </span>
        )}
      </div>
    </div>
  );
}

function QuestionText({ q }: { q: BankQuestion }) {
  return (
    <div className="space-y-1 text-sm text-text">
      {q.questionText && <p className="whitespace-pre-wrap">{q.questionText}</p>}
      {q.qtype !== "CQ" && q.options.some(Boolean) && (
        <ol className="grid grid-cols-2 gap-x-4 text-sm">
          {q.options.map((o, i) => (
            <li key={i} className={q.answer === i ? "font-bold text-emerald-700" : ""}>
              ({ANSWER_LETTERS[i]}) {o}
            </li>
          ))}
        </ol>
      )}
      {q.qtype === "CQ" &&
        q.cqParts.map((c) => (
          <p key={c.label} className="whitespace-pre-wrap">
            ({c.label}) {c.text} <span className="text-muted">[{toBn(c.marks)}]</span>
          </p>
        ))}
    </div>
  );
}

export function placeText(t: Taxonomy | null, q: { classId: string; subjectId: string; chapterId: string | null; topicId: string | null }) {
  if (!t) return "";
  const cls = t.classes.find((c) => c.id === q.classId)?.name;
  const sub = t.subjects.find((s) => s.id === q.subjectId)?.name;
  const ch = t.chapters.find((c) => c.id === q.chapterId);
  const tp = t.topics.find((x) => x.id === q.topicId)?.name;
  return [cls, sub, ch ? chapterLabel(ch) : "অধ্যায় ঠিক হয়নি", tp].filter(Boolean).join(" › ");
}
