"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Save, Shuffle, Trash2, AlertTriangle, CheckCircle2 } from "lucide-react";
import { PartImage } from "./PartImage";
import { OPTIONS, type Answer, type BankItem } from "../lib/types";
import { toBn } from "../lib/layout";
import type { Draft } from "../lib/items";

interface Props {
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft | null>>;
  onBack: () => void;
  onSave: (items: BankItem[], thenGenerate: boolean) => Promise<void>;
}

const KEY_MAP: Record<string, Exclude<Answer, "">> = {
  "1": "ক", "2": "খ", "3": "গ", "4": "ঘ",
  "১": "ক", "২": "খ", "৩": "গ", "৪": "ঘ",
  a: "ক", b: "খ", c: "গ", d: "ঘ",
  ক: "ক", খ: "খ", গ: "গ", ঘ: "ঘ",
};

export function AnswerView({ draft, setDraft, onBack, onSave }: Props) {
  const [current, setCurrent] = useState(0);
  const [bulk, setBulk] = useState("");
  const [saving, setSaving] = useState(false);
  const rowRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const flat = useMemo(() => draft.items.flatMap((it) => it.questions.map((q) => ({ item: it, q }))), [draft.items]);
  const answered = flat.filter((f) => f.q.answer).length;

  const setAnswer = (qid: string, a: Answer) =>
    setDraft((d) => d && { ...d, items: d.items.map((it) => ({ ...it, questions: it.questions.map((q) => (q.id === qid ? { ...q, answer: a } : q)) })) });

  const removeQuestion = (qid: string) =>
    setDraft((d) => d && { ...d, items: d.items.map((it) => ({ ...it, questions: it.questions.filter((q) => q.id !== qid) })).filter((it) => it.questions.length > 0) });

  const go = (i: number) => {
    const n = Math.max(0, Math.min(flat.length - 1, i));
    setCurrent(n);
    rowRefs.current[n]?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      const a = KEY_MAP[e.key.toLowerCase()];
      if (a && flat[current]) {
        e.preventDefault();
        setAnswer(flat[current].q.id, a);
        go(current + 1);
      } else if (e.key === "ArrowDown" || e.key === "Enter") {
        e.preventDefault();
        go(current + 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        go(current - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, flat]);

  const applyBulk = () => {
    const letters = Array.from(bulk.toLowerCase())
      .map((ch) => KEY_MAP[ch])
      .filter(Boolean) as Exclude<Answer, "">[];
    if (!letters.length) return;
    const byId = new Map<string, Answer>();
    flat.forEach((f, i) => {
      if (i < letters.length) byId.set(f.q.id, letters[i]);
    });
    setDraft((d) => d && { ...d, items: d.items.map((it) => ({ ...it, questions: it.questions.map((q) => (byId.has(q.id) ? { ...q, answer: byId.get(q.id)! } : q)) })) });
  };

  const save = async (gen: boolean) => {
    setSaving(true);
    try {
      await onSave(draft.items, gen);
    } finally {
      setSaving(false);
    }
  };

  let idx = -1;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-white p-3">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-semibold hover:bg-bg-soft">
          <ArrowLeft className="h-4 w-4" /> বক্স ঠিক করায় ফেরো
        </button>
        <div className={`rounded-lg px-3 py-1.5 text-sm font-bold ${answered === flat.length ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
          উত্তর দেওয়া হয়েছে {toBn(answered)}/{toBn(flat.length)}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button disabled={saving} onClick={() => save(false)} className="inline-flex items-center gap-1.5 rounded-lg border border-primary px-3 py-1.5 text-sm font-bold text-primary hover:bg-primary/5 disabled:opacity-50">
            <Save className="h-4 w-4" /> প্রশ্ন ব্যাংকে সেভ করো
          </button>
          <button disabled={saving} onClick={() => save(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-sm font-bold text-white disabled:opacity-50">
            <Shuffle className="h-4 w-4" /> সেভ করে এখনই সেট বানাও
          </button>
        </div>
      </div>

      {draft.warnings.length > 0 && (
        <div className="space-y-1 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800">
          {draft.warnings.map((w, i) => (
            <p key={i} className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" /> {w}
            </p>
          ))}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-3">
          {draft.items.map((it) => (
            <div key={it.id} className={`rounded-2xl border bg-white p-3 ${it.kind === "group" ? "border-orange-300" : "border-border"}`}>
              {it.kind === "group" && (
                <div className="mb-3 rounded-xl bg-orange-50/60 p-2">
                  <p className="mb-1 text-xs font-bold text-orange-700">উদ্দীপক · পরের {toBn(it.questions.length)}টা প্রশ্ন এর সাথে একসাথে থাকবে</p>
                  <p className="mb-1 text-sm font-bold text-text">নিচের তথ্যের আলোকে [নতুন নম্বর] নং প্রশ্নের উত্তর দাও:</p>
                  {it.stimulus.map((p, i) => (
                    <PartImage key={i} part={p} />
                  ))}
                </div>
              )}
              <div className="space-y-2">
                {it.questions.map((q) => {
                  idx++;
                  const i = idx;
                  return (
                    <div
                      key={q.id}
                      ref={(el) => {
                        rowRefs.current[i] = el;
                      }}
                      onClick={() => setCurrent(i)}
                      className={`flex flex-col gap-3 rounded-xl border p-2 transition md:flex-row md:items-center ${i === current ? "border-primary ring-2 ring-primary/20" : "border-transparent hover:border-border"}`}
                    >
                      <div className="flex min-w-0 flex-1 gap-2">
                        <span className="mt-1 w-8 shrink-0 text-right text-sm font-extrabold text-primary">{toBn(i + 1)}.</span>
                        <div className="min-w-0 space-y-1">
                          {q.parts.map((p, k) => (
                            <PartImage key={k} part={p} />
                          ))}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 md:flex-col md:items-end">
                        <div className="flex gap-1.5">
                          {OPTIONS.map((o) => (
                            <button
                              key={o}
                              onClick={(e) => {
                                e.stopPropagation();
                                setAnswer(q.id, q.answer === o ? "" : o);
                                if (q.answer !== o) go(i + 1);
                              }}
                              className={`h-10 w-10 rounded-full border-2 text-lg font-bold transition ${q.answer === o ? "border-primary bg-primary text-white" : "border-border bg-white text-text hover:border-primary"}`}
                            >
                              {o}
                            </button>
                          ))}
                        </div>
                        <span className={`text-[11px] font-semibold ${q.parts.some((p) => p.opts) ? "text-emerald-600" : "text-amber-600"}`}>
                          {q.parts.some((p) => p.opts) ? "অপশন এলোমেলো হবে" : "অপশন যেমন আছে থাকবে"}
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeQuestion(q.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-red-500 hover:bg-red-50"
                        >
                          <Trash2 className="h-3 w-3" /> প্রশ্নটা বাদ দাও
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <aside className="space-y-3 xl:sticky xl:top-4 xl:self-start">
          <div className="space-y-2 rounded-2xl border border-border bg-white p-4 text-sm leading-relaxed text-muted">
            <p className="font-bold text-text">তাড়াতাড়ি উত্তর দেওয়ার উপায়</p>
            <p>কিবোর্ডে ১-৪ বা ক-ঘ (অথবা 1-4 / a-d) চাপো। উত্তর বসে যাবে আর পরের প্রশ্নে চলে যাবে। ↑ ↓ দিয়ে আগে-পরে যাও।</p>
          </div>
          <div className="space-y-2 rounded-2xl border border-border bg-white p-4">
            <p className="text-sm font-bold text-text">সব উত্তর একসাথে লেখো</p>
            <p className="text-xs text-muted">১ নং থেকে পরপর, যেমন: কখগঘকখ... বা 1 2 3 4</p>
            <textarea value={bulk} onChange={(e) => setBulk(e.target.value)} rows={3} className="w-full rounded-lg border border-border p-2 text-sm" placeholder="কখগঘ খগকঘ ..." />
            <button onClick={applyBulk} className="w-full rounded-lg bg-primary/10 px-3 py-1.5 text-sm font-bold text-primary hover:bg-primary/15">
              বসিয়ে দাও
            </button>
          </div>
          {answered === flat.length && flat.length > 0 && (
            <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" /> সব প্রশ্নের উত্তর দেওয়া হয়ে গেছে
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
