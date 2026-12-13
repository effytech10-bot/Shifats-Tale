"use client";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Save, Trash2 } from "lucide-react";
import { Modal } from "./Modal";
import { PlacementPicker, type PlacementValue } from "./PlacementPicker";
import { DifficultyPicker, TagsPicker } from "./LabelsPicker";
import { PartImage } from "../PartImage";
import { deleteQuestionsAction, updateQuestionAction } from "@/app/actions/question-bank";
import {
  ANSWER_LETTERS,
  CQ_LABELS,
  QTYPES,
  QTYPE_LABEL,
  type BankQuestion,
  type CqPart,
  type Difficulty,
  type QType,
  type Taxonomy,
} from "@/lib/question-bank/model";

interface Props {
  question: BankQuestion;
  taxonomy: Taxonomy | null;
  reloadTaxonomy: () => Promise<unknown>;
  onClose: () => void;
  onSaved: (q: BankQuestion) => void;
  onDeleted: (id: string) => void;
}

const emptyCq = (): CqPart[] => CQ_LABELS.map((label, i) => ({ label, marks: [1, 2, 3, 4][i], text: "", hint: "" }));

/** Everything a teacher can change on one question. */
export function QuestionEditor({ question: q, taxonomy, reloadTaxonomy, onClose, onSaved, onDeleted }: Props) {
  const [qtype, setQtype] = useState<QType>(q.qtype);
  const [place, setPlace] = useState<PlacementValue>({ classId: q.classId, subjectId: q.subjectId, chapterId: q.chapterId, topicId: q.topicId });
  const [answer, setAnswer] = useState<number | null>(q.answer);
  const [difficulty, setDifficulty] = useState<Difficulty | null>(q.difficulty);
  const [tags, setTags] = useState<string[]>(q.tags);
  const [boardName, setBoardName] = useState(q.boardName);
  const [boardYear, setBoardYear] = useState(q.boardYear ? String(q.boardYear) : "");
  const [text, setText] = useState(q.questionText);
  const [options, setOptions] = useState<string[]>([0, 1, 2, 3].map((i) => q.options[i] ?? ""));
  const [explanation, setExplanation] = useState(q.explanation);
  const [cq, setCq] = useState<CqPart[]>(q.cqParts.length ? q.cqParts : emptyCq());
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);

  const isCq = qtype === "CQ";
  const year = boardYear.trim() ? Number(toAscii(boardYear.trim())) : null;

  const save = async () => {
    if (!place.classId || !place.subjectId) {
      toast.error("শ্রেণি আর বিষয় বাছাই করুন।");
      return;
    }
    if (year !== null && (!Number.isInteger(year) || year < 1990 || year > 2100)) {
      toast.error("বোর্ডের সালটা ঠিক করে লিখুন, যেমন ২০২৪।");
      return;
    }
    setBusy("save");
    const res = await updateQuestionAction(q.id, {
      qtype,
      classId: place.classId,
      subjectId: place.subjectId,
      chapterId: place.chapterId,
      topicId: place.topicId,
      answer: isCq ? null : answer,
      difficulty,
      tags,
      boardName,
      boardYear: year,
      questionText: text,
      options: isCq ? [] : trimOptions(options),
      explanation,
      cqParts: isCq ? cq.filter((c) => c.text.trim() || c.hint.trim()) : [],
    });
    setBusy(null);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    toast.success(res.data.status === "READY" ? "সেভ হয়েছে, প্রশ্নটা প্রস্তুত।" : "সেভ হয়েছে। উত্তর আর অধ্যায় দিলে প্রশ্নটা প্রস্তুত হবে।");
    onSaved(res.data);
    void reloadTaxonomy();
    onClose();
  };

  const remove = async () => {
    if (!window.confirm("প্রশ্নটা ব্যাংক থেকে একেবারে মুছে যাবে। মুছবেন?")) return;
    setBusy("delete");
    const res = await deleteQuestionsAction([q.id]);
    setBusy(null);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    toast.success("প্রশ্নটা মুছে গেছে।");
    onDeleted(q.id);
    void reloadTaxonomy();
    onClose();
  };

  return (
    <Modal title="প্রশ্ন ঠিক করা" onClose={onClose} wide>
      <div className="space-y-4">
        {q.parts.length > 0 && (
          <div className="space-y-1 rounded-xl border border-border p-2">
            {q.parts.map((p, i) => (
              <PartImage key={i} part={p} />
            ))}
          </div>
        )}

        <Section label="ধরন">
          <div className="flex flex-wrap gap-1.5">
            {QTYPES.map((t) => (
              <Toggle key={t} on={qtype === t} onClick={() => setQtype(t)}>
                {QTYPE_LABEL[t]}
              </Toggle>
            ))}
          </div>
        </Section>

        <Section label="ব্যাংকের কোথায়">
          <PlacementPicker taxonomy={taxonomy} value={place} onChange={setPlace} onAdded={reloadTaxonomy} compact />
        </Section>

        {!isCq && (
          <Section label="সঠিক উত্তর">
            <div className="flex gap-1.5">
              {ANSWER_LETTERS.map((l, i) => (
                <Toggle key={l} on={answer === i} onClick={() => setAnswer(answer === i ? null : i)}>
                  {l}
                </Toggle>
              ))}
            </div>
          </Section>
        )}

        <Section label="কঠিনতা">
          <DifficultyPicker value={difficulty} onChange={setDifficulty} />
        </Section>
        <Section label="ট্যাগ">
          <TagsPicker value={tags} onChange={setTags} />
        </Section>
        <div className="grid grid-cols-2 gap-3">
          <Input label="বোর্ড বা পরীক্ষার নাম" value={boardName} onChange={setBoardName} placeholder="যেমন: ঢাকা বোর্ড" />
          <Input label="সাল" value={boardYear} onChange={setBoardYear} placeholder="যেমন: ২০২৪" />
        </div>

        <Section label={q.parts.length ? "প্রশ্নের লেখা (খোঁজার জন্য, না দিলেও চলে)" : "প্রশ্নের লেখা"}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
        </Section>

        {!isCq && !q.parts.length && (
          <Section label="অপশন">
            <div className="grid gap-2 sm:grid-cols-2">
              {options.map((o, i) => (
                <label key={i} className="flex items-center gap-2 text-sm font-bold">
                  {ANSWER_LETTERS[i]}
                  <input
                    value={o}
                    onChange={(e) => setOptions((list) => list.map((x, j) => (j === i ? e.target.value : x)))}
                    className="min-w-0 flex-1 rounded-lg border border-border px-2 py-1.5 font-normal"
                  />
                </label>
              ))}
            </div>
          </Section>
        )}

        {isCq && <CqEditor value={cq} onChange={setCq} />}

        <Section label="ব্যাখ্যা বা সমাধান">
          <textarea value={explanation} onChange={(e) => setExplanation(e.target.value)} rows={2} className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
        </Section>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          <button type="button" disabled={!!busy} onClick={remove} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">
            {busy === "delete" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} মুছে ফেলো
          </button>
          <button type="button" disabled={!!busy} onClick={save} className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
            {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} সেভ করো
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function CqEditor({ value, onChange }: { value: CqPart[]; onChange: (v: CqPart[]) => void }) {
  const set = (i: number, patch: Partial<CqPart>) => onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <Section label="সৃজনশীলের অংশ">
      <div className="space-y-2">
        {value.map((c, i) => (
          <div key={c.label} className="grid gap-1 rounded-lg border border-border p-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              ({c.label})
              <span className="ml-auto text-xs text-muted">নম্বর</span>
              <input
                type="number"
                min={0}
                max={100}
                value={c.marks}
                onChange={(e) => set(i, { marks: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                className="w-16 rounded-lg border border-border px-2 py-1 text-sm"
              />
            </div>
            <textarea value={c.text} onChange={(e) => set(i, { text: e.target.value })} rows={2} placeholder="প্রশ্ন" className="rounded-lg border border-border px-2 py-1.5 text-sm" />
            <textarea value={c.hint} onChange={(e) => set(i, { hint: e.target.value })} rows={1} placeholder="উত্তরের সংকেত (ঐচ্ছিক)" className="rounded-lg border border-border px-2 py-1.5 text-sm" />
          </div>
        ))}
      </div>
    </Section>
  );
}

export function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <span className="text-xs font-bold text-muted">{label}</span>
      {children}
    </div>
  );
}

export function Input({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="grid gap-1 text-xs font-bold text-muted">
      {label}
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-text" />
    </label>
  );
}

export function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs font-bold transition ${on ? "border-primary bg-primary text-white" : "border-border bg-white text-text hover:border-primary/60"}`}
    >
      {children}
    </button>
  );
}

export const toAscii = (s: string) => s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));

/** Keeps four options when any is filled, none otherwise. */
export function trimOptions(o: string[]): string[] {
  return o.some((x) => x.trim()) ? o.map((x) => x.trim()) : [];
}
