"use client";
import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { FileUp, ListChecks, Library, Printer, Loader2, ClipboardList, type LucideIcon } from "lucide-react";
import { EMPTY_META, ExtractView, type ExtractMeta } from "./ExtractView";
import { AnswerView } from "./AnswerView";
import { BankView } from "./BankView";
import { GeneratorFlow, scrollToTop } from "./generator/GeneratorFlow";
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

const isTab = (t: string): t is Tab => TABS.some((x) => x.id === t);

export function QuestionSetStudio({ initialTab = "extract", header }: { initialTab?: Tab; header?: React.ReactNode }) {
  const [tab, setTabState] = useState<Tab>(isTab(initialTab) && initialTab !== "answer" ? initialTab : "extract");
  // keep ?tab= in the address, so the sidebar shows the right page and a reload opens the same tab
  const setTab = (t: Tab) => {
    setTabState(t);
    const url = new URL(window.location.href);
    if (url.searchParams.get("tab") !== t) {
      url.searchParams.set("tab", t);
      window.history.replaceState(window.history.state, "", url.pathname + url.search);
    }
  };
  const [pages, setPages] = useState<PageDoc[]>([]);
  const [meta, setMeta] = useState<ExtractMeta>(EMPTY_META);
  const { taxonomy, reload: reloadTaxonomy } = useTaxonomy();
  // the sidebar's "Question Bank" link opens the same page with ?tab=bank
  useEffect(() => {
    if (isTab(initialTab) && initialTab !== "answer") setTabState(initialTab);
  }, [initialTab]);
  const [draft, setDraft] = useState<Draft | null>(null);
  // questions sent to the generator from the bank or a fresh upload; nonce makes a repeat send count
  const [incoming, setIncoming] = useState<{ items: BankItem[]; nonce: number } | null>(null);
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
    scrollToTop();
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
      setIncoming({ items, nonce: Date.now() });
      setTab("generate");
    } else setTab("bank");
    scrollToTop();
  };

  const enabled = (t: Tab) => (t === "answer" ? !!draft : true);

  return (
    <div className="space-y-6">
      {tab !== "generate" && header}
      {/* the generator has its own header and steps, so it opens on its own from the sidebar */}
      <nav className="flex flex-wrap gap-2" hidden={tab === "generate"}>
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
            setIncoming({ items, nonce: Date.now() });
            setTab("generate");
            scrollToTop();
          }}
        />
      )}
      {/* hidden, not unmounted, on other tabs, so going to the bank or an exam keeps the sets */}
      <div hidden={tab !== "generate"}>
        <GeneratorFlow
          taxonomy={taxonomy}
          incoming={incoming}
          onOpenBank={() => setTab("bank")}
          onOpenExam={(id) => {
            setExamId(id);
            setTab("exams");
            scrollToTop();
          }}
        />
      </div>
      {tab === "exams" && <ExamsView openId={examId} setOpenId={setExamId} onMake={() => setTab("bank")} />}
    </div>
  );
}
