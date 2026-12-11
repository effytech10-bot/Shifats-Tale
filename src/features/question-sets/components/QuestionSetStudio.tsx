"use client";
import React, { useState } from "react";
import { FileUp, ListChecks, Library, Printer, CheckCircle2, Loader2, ClipboardList, type LucideIcon } from "lucide-react";
import { ExtractView, type ExtractMeta } from "./ExtractView";
import { AnswerView } from "./AnswerView";
import { BankView } from "./BankView";
import { GenerateView } from "./GenerateView";
import { ExamsView } from "./ExamsView";
import { buildDraft, type Draft } from "../lib/items";
import { saveItems } from "../lib/store";
import { toBn } from "../lib/layout";
import type { BankItem, PageDoc } from "../lib/types";

type Tab = "extract" | "answer" | "bank" | "generate" | "exams";

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "extract", label: "১. আপলোড ও বক্স ঠিক করা", icon: FileUp },
  { id: "answer", label: "২. উত্তর দেওয়া", icon: ListChecks },
  { id: "bank", label: "৩. প্রশ্ন ব্যাংক", icon: Library },
  { id: "generate", label: "৪. সেট বানানো ও প্রিন্ট", icon: Printer },
  { id: "exams", label: "আমার পরীক্ষা ও রেজাল্ট", icon: ClipboardList },
];

export function QuestionSetStudio() {
  const [tab, setTab] = useState<Tab>("extract");
  const [pages, setPages] = useState<PageDoc[]>([]);
  const [meta, setMeta] = useState<ExtractMeta>({ source: "", className: "", subject: "", chapter: "" });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [genItems, setGenItems] = useState<BankItem[]>([]);
  const [bankKey, setBankKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [examId, setExamId] = useState<string | null>(null);

  const [cropping, setCropping] = useState(false);
  const crop = async () => {
    setCropping(true);
    await new Promise((r) => setTimeout(r, 30));
    const d = await buildDraft(pages, { ...meta, source: meta.source || "প্রশ্নপত্র" }).finally(() => setCropping(false));
    // keep answers already given for the same question numbers when re-cropping
    if (draft) {
      const prev = draft.items.flatMap((it) => it.questions);
      d.items.forEach((it) => it.questions.forEach((q) => (q.answer = prev.find((p) => p.sourceNo === q.sourceNo)?.answer || "")));
    }
    setDraft(d);
    setTab("answer");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const save = async (items: BankItem[], thenGenerate: boolean) => {
    await saveItems(items);
    setBankKey((k) => k + 1);
    const n = items.reduce((s, it) => s + it.questions.length, 0);
    setNotice(`${toBn(n)}টা প্রশ্ন ব্যাংকে সেভ হয়েছে।`);
    setTimeout(() => setNotice(null), 5000);
    // a fresh upload can start now
    setPages([]);
    setDraft(null);
    setMeta((m) => ({ ...m, source: "" }));
    if (thenGenerate) {
      setGenItems(items);
      setTab("generate");
    } else setTab("bank");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const enabled = (t: Tab) => (t === "answer" ? !!draft : t === "generate" ? genItems.length > 0 : true);

  return (
    <div className="space-y-5">
      <nav className="flex flex-wrap gap-2">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            disabled={!enabled(id)}
            onClick={() => {
              setTab(id);
              if (id === "exams") setExamId(null);
            }}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${tab === id ? "bg-primary text-white shadow" : "border border-border bg-white text-text hover:border-primary/60"}`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </nav>
      {notice && (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700">
          <CheckCircle2 className="h-4 w-4" /> {notice}
        </p>
      )}

      {cropping && (
        <p className="flex items-center gap-2 rounded-xl bg-primary/5 px-4 py-2 text-sm font-semibold text-primary">
          <Loader2 className="h-4 w-4 animate-spin" /> প্রশ্নগুলো কাটছি আর প্রতিটার ক-খ-গ-ঘ খুঁজছি...
        </p>
      )}
      {tab === "extract" && <ExtractView pages={pages} setPages={setPages} meta={meta} setMeta={setMeta} onCrop={crop} />}
      {tab === "answer" && draft && <AnswerView draft={draft} setDraft={setDraft} onBack={() => setTab("extract")} onSave={save} />}
      {tab === "bank" && (
        <BankView
          refreshKey={bankKey}
          onUpload={() => setTab("extract")}
          onUse={(items) => {
            setGenItems(items);
            setTab("generate");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
      {genItems.length > 0 && (
        // hidden, not unmounted, while the saved exam is open, so going back keeps the generated sets
        <div hidden={tab !== "generate"}>
          <GenerateView
            key={genItems.map((i) => i.id).join()}
            items={genItems}
            onBack={() => setTab("bank")}
            onOpenExam={(id) => {
              setExamId(id);
              setTab("exams");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        </div>
      )}
      {tab === "exams" && <ExamsView openId={examId} setOpenId={setExamId} onMake={() => setTab("bank")} />}
    </div>
  );
}
