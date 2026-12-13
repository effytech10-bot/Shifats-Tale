"use client";
import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { FileUp, ListChecks, Library, Printer, Loader2, ClipboardList, type LucideIcon } from "lucide-react";
import { EMPTY_META, ExtractView, type ExtractMeta } from "./ExtractView";
import { AnswerView } from "./AnswerView";
import { BankView } from "./BankView";
import { GenerateView } from "./GenerateView";
import { ExamsView } from "./ExamsView";
import { buildDraft, type Draft } from "../lib/items";
import { placementNames, saveItemsToBank } from "../lib/cloud";
import { useTaxonomy } from "./bank/useTaxonomy";
import { toBn } from "../lib/layout";
import type { BankItem, PageDoc } from "../lib/types";

export type Tab = "extract" | "answer" | "bank" | "generate" | "exams";

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "extract", label: "১. আপলোড ও বক্স ঠিক করা", icon: FileUp },
  { id: "answer", label: "২. উত্তর দেওয়া", icon: ListChecks },
  { id: "bank", label: "৩. প্রশ্ন ব্যাংক", icon: Library },
  { id: "generate", label: "৪. সেট বানানো ও প্রিন্ট", icon: Printer },
  { id: "exams", label: "আমার পরীক্ষা ও রেজাল্ট", icon: ClipboardList },
];

export function QuestionSetStudio({ initialTab = "extract" }: { initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab === "bank" || initialTab === "exams" ? initialTab : "extract");
  const [pages, setPages] = useState<PageDoc[]>([]);
  const [meta, setMeta] = useState<ExtractMeta>(EMPTY_META);
  const { taxonomy, reload: reloadTaxonomy } = useTaxonomy();
  // the sidebar's "Question Bank" link opens the same page with ?tab=bank
  useEffect(() => {
    if (initialTab === "bank" || initialTab === "exams") setTab(initialTab);
  }, [initialTab]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [genItems, setGenItems] = useState<BankItem[]>([]);
  const [bankKey, setBankKey] = useState(0);
  const [examId, setExamId] = useState<string | null>(null);

  const [cropping, setCropping] = useState(false);
  const crop = async () => {
    setCropping(true);
    await new Promise((r) => setTimeout(r, 30));
    const d = await buildDraft(pages, { ...placementNames(taxonomy, meta.placement), source: meta.source || "প্রশ্নপত্র" }).finally(() => setCropping(false));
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
    const { classId, subjectId, chapterId, topicId } = meta.placement;
    if (!classId || !subjectId) {
      toast.error("কোন শ্রেণি আর বিষয়ে রাখবেন, সেটা প্রথম ধাপে বাছাই করুন।");
      return;
    }
    const toastId = toast.loading("সেভ শুরু করছি...");
    try {
      const res = await saveItemsToBank(
        items,
        {
          sourceName: meta.source || "প্রশ্নপত্র",
          origin: "UPLOAD",
          pageCount: pages.length || null,
          qtype: meta.qtype,
          placement: { classId, subjectId, chapterId, topicId },
          labels: { difficulty: meta.difficulty, tags: meta.tags },
        },
        (text) => toast.loading(text, { id: toastId })
      );
      const drafts = res.questionCount - res.readyCount;
      toast.success(
        `${toBn(res.questionCount)}টা প্রশ্ন ব্যাংকে উঠেছে।` + (drafts > 0 ? ` ${toBn(drafts)}টা খসড়া আছে, উত্তর বা অধ্যায় দিলে প্রস্তুত হবে।` : ""),
        { id: toastId, duration: 6000 }
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "সেভ করা যায়নি। আবার চেষ্টা করুন।", { id: toastId });
      return;
    }
    setBankKey((k) => k + 1);
    void reloadTaxonomy();
    // a fresh upload can start now; the place in the bank and the labels stay for the next paper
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
      {cropping && (
        <p className="flex items-center gap-2 rounded-xl bg-primary/5 px-4 py-2 text-sm font-semibold text-primary">
          <Loader2 className="h-4 w-4 animate-spin" /> প্রশ্নগুলো কাটছি আর প্রতিটার ক-খ-গ-ঘ খুঁজছি...
        </p>
      )}
      {tab === "extract" && <ExtractView pages={pages} setPages={setPages} meta={meta} setMeta={setMeta} taxonomy={taxonomy} reloadTaxonomy={reloadTaxonomy} onCrop={crop} />}
      {tab === "answer" && draft && <AnswerView draft={draft} setDraft={setDraft} onBack={() => setTab("extract")} onSave={save} />}
      {tab === "bank" && (
        <BankView
          refreshKey={bankKey}
          taxonomy={taxonomy}
          reloadTaxonomy={reloadTaxonomy}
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
