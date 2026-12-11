"use client";
import React, { useMemo, useState } from "react";
import { ArrowLeft, Loader2, Printer, FileDown, Shuffle, KeyRound, FileJson, AlertTriangle } from "lucide-react";
import { buildAnswerKeyPage, buildSet, DEFAULT_STIMULUS_TEXT, setCodes, shuffled, toBn } from "../lib/layout";
import { LinkToExamPanel } from "./LinkToExamPanel";
import { download, pagesToPdf, printPages } from "../lib/output";
import type { BankItem, ExamConfig, GeneratedSet } from "../lib/types";

interface Props {
  items: BankItem[];
  onBack: () => void;
  /** open an exam's results in "আমার পরীক্ষা" */
  onOpenExam?: (examId: string) => void;
}

export function GenerateView({ items, onBack, onOpenExam }: Props) {
  const qTotal = items.reduce((s, it) => s + it.questions.length, 0);
  const unanswered = items.reduce((s, it) => s + it.questions.filter((q) => !q.answer).length, 0);
  const [cfg, setCfg] = useState<ExamConfig>(() => ({
    title: "বহুনির্বাচনি পরীক্ষা",
    institution: "",
    subject: items[0]?.subject || "",
    className: items[0]?.className || "",
    duration: `${toBn(qTotal)} মিনিট`,
    fullMarks: toBn(qTotal),
    setCount: 4,
    setLabels: "bn",
    columns: 3,
    sizePct: 100,
    fitOnePage: true,
    firstSetOriginal: true,
    seed: Math.floor(Math.random() * 1e9),
    shuffleOptions: true,
    stimulusText: DEFAULT_STIMULUS_TEXT,
    // students answer on the exam's OMR sheet, not on the question paper
    scannable: false,
  }));
  const [sets, setSets] = useState<GeneratedSet[] | null>(null);
  const [keyPage, setKeyPage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<number>(0); // set index, or -1 = answer key
  /** bumps when new sets are made, so the exam link starts again for them */
  const [generation, setGeneration] = useState(0);

  const up = <K extends keyof ExamConfig>(k: K, v: ExamConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));

  const generate = async (reshuffle = false) => {
    const c = reshuffle ? { ...cfg, seed: Math.floor(Math.random() * 1e9) } : cfg;
    if (reshuffle) setCfg(c);
    const codes = setCodes(c);
    const out: GeneratedSet[] = [];
    try {
      for (let i = 0; i < codes.length; i++) {
        setBusy(`সেট ${codes[i]} বানাচ্ছি (${toBn(i + 1)}/${toBn(codes.length)})...`);
        await new Promise((r) => setTimeout(r, 20));
        const original = i === 0 && c.firstSetOriginal;
        const order = original ? items : shuffled(items, c.seed + i * 7919);
        out.push(await buildSet(order, c, codes[i], original ? null : c.seed + i * 104729));
      }
      setBusy("উত্তরমালা বানাচ্ছি...");
      const k = await buildAnswerKeyPage(out, c);
      setSets(out);
      setKeyPage(k);
      setTab(0);
      setGeneration((g) => g + 1);
    } catch (e) {
      console.error(e);
      alert("সেট বানাতে সমস্যা হয়েছে।");
    } finally {
      setBusy(null);
    }
  };

  const allPages = useMemo(() => (sets ? sets.flatMap((s) => s.pages) : []), [sets]);
  const fileBase = (cfg.title || "exam").replace(/[\\/:*?"<>|]+/g, " ").trim();

  const doPdf = async (urls: string[], name: string) => {
    setBusy("PDF বানাচ্ছি...");
    try {
      download(await pagesToPdf(urls), name);
    } finally {
      setBusy(null);
    }
  };
  const doPrint = async (urls: string[]) => {
    setBusy("প্রিন্ট খুলছি...");
    const done = () => setBusy(null);
    setTimeout(done, 4000);
    await printPages(urls);
    done();
  };
  const keyJson = () => {
    if (!sets) return;
    const data = {
      title: cfg.title,
      subject: cfg.subject,
      className: cfg.className,
      questionCount: qTotal,
      sets: Object.fromEntries(sets.map((s) => [s.code, s.answers])),
    };
    download(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), `${fileBase} - answer-key.json`);
  };

  const cur = sets && tab >= 0 ? sets[tab] : null;
  const curPages = cur ? cur.pages : keyPage ? [keyPage] : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-white p-3">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-semibold hover:bg-bg-soft">
          <ArrowLeft className="h-4 w-4" /> ফেরো
        </button>
        <p className="text-sm font-bold text-text">
          {toBn(qTotal)}টা প্রশ্ন · {toBn(items.length)}টা ইউনিট (উদ্দীপকের প্রশ্নগুলো একসাথে থাকবে)
        </p>
        {unanswered > 0 && (
          <p className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-700">
            <AlertTriangle className="h-4 w-4" /> {toBn(unanswered)}টা প্রশ্নের উত্তর দেওয়া হয়নি
          </p>
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="space-y-3 rounded-2xl border border-border bg-white p-4 xl:sticky xl:top-4 xl:self-start">
          <p className="font-bold text-text">পরীক্ষার তথ্য</p>
          <F label="প্রতিষ্ঠানের নাম" v={cfg.institution} on={(v) => up("institution", v)} ph="যেমন: আদর্শ উচ্চ বিদ্যালয়" />
          <F label="পরীক্ষার নাম" v={cfg.title} on={(v) => up("title", v)} />
          <div className="grid grid-cols-2 gap-2">
            <F label="শ্রেণি" v={cfg.className} on={(v) => up("className", v)} />
            <F label="বিষয়" v={cfg.subject} on={(v) => up("subject", v)} />
            <F label="সময়" v={cfg.duration} on={(v) => up("duration", v)} />
            <F label="পূর্ণমান" v={cfg.fullMarks} on={(v) => up("fullMarks", v)} />
          </div>
          <p className="pt-2 font-bold text-text">সেট</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid min-w-0 gap-1 text-xs font-bold text-muted">
              কয়টা সেট
              <select value={cfg.setCount} onChange={(e) => up("setCount", Number(e.target.value))} className="w-full min-w-0 rounded-lg border border-border px-2 py-2 text-sm text-text">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {toBn(n)}টা
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-xs font-bold text-muted">
              সেটের নাম
              <select value={cfg.setLabels} onChange={(e) => up("setLabels", e.target.value as ExamConfig["setLabels"])} className="w-full min-w-0 rounded-lg border border-border px-2 py-2 text-sm text-text">
                <option value="bn">ক, খ, গ, ঘ</option>
                <option value="num">১, ২, ৩, ৪</option>
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-xs font-bold text-muted">
              কলাম
              <select value={cfg.columns} onChange={(e) => up("columns", Number(e.target.value) as 2 | 3)} className="w-full min-w-0 rounded-lg border border-border px-2 py-2 text-sm text-text">
                <option value={2}>২ কলাম</option>
                <option value={3}>৩ কলাম</option>
              </select>
            </label>
            <label className={`grid min-w-0 gap-1 text-xs font-bold text-muted ${cfg.fitOnePage ? "opacity-40" : ""}`}>
              লেখার সাইজ
              <select disabled={cfg.fitOnePage} value={cfg.sizePct} onChange={(e) => up("sizePct", Number(e.target.value))} className="w-full min-w-0 rounded-lg border border-border px-2 py-2 text-sm text-text">
                {[80, 90, 100, 110, 120].map((n) => (
                  <option key={n} value={n}>
                    {toBn(n)}%
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold text-text">
            <input type="checkbox" checked={cfg.fitOnePage} onChange={(e) => up("fitOnePage", e.target.checked)} className="h-4 w-4" />
            সব প্রশ্ন এক পৃষ্ঠায় আঁটাও (সাইজ আপনা থেকে)
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold text-text">
            <input type="checkbox" checked={cfg.shuffleOptions} onChange={(e) => up("shuffleOptions", e.target.checked)} className="h-4 w-4" />
            অপশন (ক খ গ ঘ) এলোমেলো করো
          </label>
          <label className="grid min-w-0 gap-1 text-xs font-bold text-muted">
            উদ্দীপকের উপরের লাইন ({"{q}"} = প্রশ্ন নম্বর)
            <input value={cfg.stimulusText} onChange={(e) => up("stimulusText", e.target.value)} className="w-full min-w-0 rounded-lg border border-border px-3 py-2 text-sm font-medium text-text" />
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold text-text">
            <input type="checkbox" checked={cfg.firstSetOriginal} onChange={(e) => up("firstSetOriginal", e.target.checked)} className="h-4 w-4" />
            প্রথম সেটে আসল ক্রম রাখো (প্রশ্ন ও অপশন দুটোই)
          </label>
          <button disabled={!!busy || !items.length} onClick={() => generate(false)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 font-bold text-white disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shuffle className="h-4 w-4" />}
            {sets ? "আবার বানাও (এই সেটিং দিয়ে)" : "সেট বানাও"}
          </button>
          {sets && (
            <button disabled={!!busy} onClick={() => generate(true)} className="w-full rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-bg-soft">
              নতুন করে এলোমেলো করো
            </button>
          )}
          {busy && <p className="text-center text-sm font-semibold text-primary">{busy}</p>}
        </aside>

        <div className="min-w-0 space-y-3">
          {!sets ? (
            <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-border bg-white text-sm text-muted">বাঁ দিকের তথ্য দিয়ে &ldquo;সেট বানাও&rdquo; চাপো</div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-white p-3">
                {sets.map((s, i) => (
                  <button key={s.code} onClick={() => setTab(i)} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${tab === i ? "bg-primary text-white" : "border border-border"}`}>
                    সেট {s.code} <span className="font-normal opacity-80">({toBn(s.pages.length)} পৃষ্ঠা)</span>
                  </button>
                ))}
                <button onClick={() => setTab(-1)} className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-bold ${tab === -1 ? "bg-primary text-white" : "border border-border"}`}>
                  <KeyRound className="h-4 w-4" /> উত্তরমালা
                </button>
              </div>
              {keyPage && (
                <LinkToExamPanel
                  key={generation}
                  sets={sets}
                  cfg={cfg}
                  questionCount={qTotal}
                  makePdf={() => pagesToPdf([...allPages, keyPage])}
                  onOpenResults={(id) => onOpenExam?.(id)}
                />
              )}
              <div className="flex flex-wrap gap-2 rounded-2xl border border-border bg-white p-3">
                <Btn onClick={() => doPrint(curPages)} icon={<Printer className="h-4 w-4" />} primary>
                  {cur ? `সেট ${cur.code} প্রিন্ট` : "উত্তরমালা প্রিন্ট"}
                </Btn>
                <Btn onClick={() => doPdf(curPages, cur ? `${fileBase} - সেট ${cur.code}.pdf` : `${fileBase} - উত্তরমালা.pdf`)} icon={<FileDown className="h-4 w-4" />}>
                  {cur ? `সেট ${cur.code} PDF` : "উত্তরমালা PDF"}
                </Btn>
                <span className="mx-1 hidden w-px bg-border sm:block" />
                <Btn onClick={() => doPrint(allPages)} icon={<Printer className="h-4 w-4" />}>
                  সব সেট একসাথে প্রিন্ট
                </Btn>
                <Btn onClick={() => doPdf(keyPage ? [...allPages, keyPage] : allPages, `${fileBase} - সব সেট.pdf`)} icon={<FileDown className="h-4 w-4" />}>
                  সব সেট + উত্তরমালা PDF
                </Btn>
                <Btn onClick={keyJson} icon={<FileJson className="h-4 w-4" />}>
                  উত্তরমালা JSON
                </Btn>
              </div>
              {cur && (
                <p className="rounded-xl bg-white px-3 py-2 text-sm text-muted">
                  সেট {cur.code} এর উত্তর: {cur.answers.map((a, i) => `${toBn(i + 1)}-${a || "?"}`).join("  ")}
                </p>
              )}
              <div className="space-y-4">
                {curPages.map((u, i) => (
                   
                  <img key={i} src={u} alt={`পৃষ্ঠা ${i + 1}`} className="mx-auto block w-full max-w-[820px] rounded-md border border-border bg-white shadow-sm" />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function F({ label, v, on, ph }: { label: string; v: string; on: (v: string) => void; ph?: string }) {
  return (
    <label className="grid min-w-0 gap-1 text-xs font-bold text-muted">
      {label}
      <input value={v} onChange={(e) => on(e.target.value)} placeholder={ph} className="w-full min-w-0 rounded-lg border border-border px-3 py-2 text-sm font-medium text-text" />
    </label>
  );
}

function Btn({ onClick, icon, children, primary }: { onClick: () => void; icon: React.ReactNode; children: React.ReactNode; primary?: boolean }) {
  return (
    <button onClick={onClick} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold ${primary ? "bg-primary text-white" : "border border-border hover:bg-bg-soft"}`}>
      {icon}
      {children}
    </button>
  );
}
