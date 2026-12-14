"use client";
/**
 * Step 2: the paper's settings beside a live preview of every set and the answer key.
 * There is no build button: a change waits half a second and the sets are made again.
 */
import React, { useState } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, ArrowRight, CheckCircle2, FileDown, Pencil, RefreshCw, Shuffle, ZoomIn } from "lucide-react";
import { download, pagesToPdf } from "../../lib/output";
import type { BankItem, ExamConfig, GeneratedSet } from "../../lib/types";
import {
  DEFAULT_INSTITUTION,
  DURATION_PRESETS,
  MARK_PRESETS,
  MAX_OMR_SETS,
  MAX_PRINT_SETS,
  NEGATIVE_PRESETS,
  STIMULUS_PRESETS,
  TITLE_KINDS,
  bn,
  bnNum,
  fullMarksOf,
  minutesText,
  omrProblems,
  parseMinutes,
  titleFor,
  titleKindOf,
} from "@/lib/question-sets/generator";
import { AnswerKeyTable } from "./AnswerKeyTable";
import { Btn, Card, Check, Chip, ConfirmDialog, Field, Notice, Section, Segmented, Sheet, Skeleton, StatusChip, cx, inputCls } from "../ui";
import type { BuildState } from "./GeneratorFlow";
import type { LinkedPaper } from "./FinishStep";

interface Props {
  items: BankItem[];
  qCount: number;
  cfg: ExamConfig | null;
  rawCfg: ExamConfig | null;
  setCfg: React.Dispatch<React.SetStateAction<ExamConfig | null>>;
  autoInstruction: boolean;
  setAutoInstruction: (v: boolean) => void;
  chapters: string[];
  sets: GeneratedSet[] | null;
  keyPage: string | null;
  build: BuildState;
  onRetry: () => void;
  unanswered: number;
  linked: LinkedPaper | null;
  onOpenAnswers: () => void;
  onPick: () => void;
  onNext: () => void;
}

export const fileBase = (cfg: ExamConfig) => (cfg.title || "exam").replace(/[\\/:*?"<>|]+/g, " ").trim();

type SectionId = "info" | "sets" | "look";

export function ArrangeStep(p: Props) {
  const { items, qCount, cfg, rawCfg, setCfg, sets, keyPage, build, unanswered } = p;
  const [tab, setTab] = useState(0); // set index; -1 = answer key
  const [open, setOpen] = useState<Record<SectionId, boolean>>({ info: false, sets: false, look: false });
  const [editPlace, setEditPlace] = useState(false);
  const [otherTime, setOtherTime] = useState(false);
  const [moreSets, setMoreSets] = useState(false);
  const [confirmShuffle, setConfirmShuffle] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!items.length || !cfg || !rawCfg) {
    return (
      <Card className="flex flex-col items-center gap-4 px-6 py-16 text-center">
        <p className="text-xl font-bold text-text">এখনো কোনো প্রশ্ন বাছাই হয়নি</p>
        <p className="max-w-md text-[15px] text-muted">কাগজ সাজাতে আগে প্রশ্ন ব্যাংক থেকে কয়েকটা প্রশ্ন বাছাই করুন।</p>
        <Btn variant="primary" onClick={p.onPick}>
          প্রশ্ন বাছাই করুন
        </Btn>
      </Card>
    );
  }

  const up = <K extends keyof ExamConfig>(k: K, v: ExamConfig[K]) => setCfg((c) => (c ? { ...c, [k]: v } : c));
  const toggle = (id: SectionId) => setOpen((o) => ({ ...o, [id]: !o[id] }));
  const marks = cfg.marksPerQuestion ?? 1;
  const negative = cfg.negativeMarks ?? 0;
  const minutes = parseMinutes(cfg.duration);
  const kind = titleKindOf(cfg.title);
  const problems = omrProblems({ setCount: cfg.setCount, setLabels: cfg.setLabels, questionCount: qCount, anyAnswer: unanswered < qCount });
  const onOmr = problems.length === 0;
  const printOnly = problems.some((x) => x.code === "sets" || x.code === "labels" || x.code === "questions");
  const ready = build.status === "ready" && !!sets && !!keyPage;
  const building = build.status === "building";
  const setIdx = sets && tab >= sets.length ? 0 : tab;
  const cur = sets && setIdx >= 0 ? sets[setIdx] : null;
  const pages = cur ? cur.pages : keyPage ? [keyPage] : [];
  const totalPages = sets?.reduce((s, x) => s + x.pages.length, 0) ?? 0;
  const codes = sets?.map((s) => s.code) ?? [];
  const sizePct = sets?.[0]?.sizePct;
  // one page with room left at the foot: the questions are as big as the column width allows
  const fillPct = sets?.[0]?.fillPct;
  const roomLeft = cfg.fitOnePage && cfg.columns > 1 && sets?.[0]?.pages.length === 1 && fillPct != null && fillPct < 75;

  const reshuffle = () => {
    up("seed", Math.floor(Math.random() * 1e9));
    setConfirmShuffle(false);
  };
  const pdf = async () => {
    if (!pages.length || busy) return;
    setBusy(true);
    try {
      download(await pagesToPdf(pages), cur ? `${fileBase(cfg)} - সেট ${cur.code}.pdf` : `${fileBase(cfg)} - উত্তরমালা.pdf`);
      toast.success(cur ? `সেট ${cur.code} PDF নামানো হয়েছে` : "উত্তরমালা PDF নামানো হয়েছে");
    } catch {
      toast.error("PDF বানানো যায়নি। আবার চেষ্টা করুন।");
    } finally {
      setBusy(false);
    }
  };

  const stimSample = (cfg.stimulusText || "").replace("{q}", "১ ও ২");

  return (
    <div className="space-y-4">
      {/* what the paper comes to: big numbers on wide screens, a row of chips on phones */}
      <Card className="hidden flex-wrap items-center gap-x-8 gap-y-4 p-5 lg:flex">
        {[
          ["প্রশ্ন", bn(qCount)],
          ["পূর্ণমান", bnNum(fullMarksOf(qCount, marks))],
          ["সেট", bn(cfg.setCount)],
          ["সময়", minutes ? `${bn(minutes)} মি.` : cfg.duration || "-"],
        ].map(([label, v]) => (
          <div key={label}>
            <p className="text-sm font-semibold text-muted">{label}</p>
            <p className="text-3xl font-bold text-text">{v}</p>
          </div>
        ))}
        <div className="ml-auto flex flex-wrap gap-2">
          {onOmr ? (
            <StatusChip tone="success" icon={CheckCircle2}>
              OMR শিটে স্ক্যান হবে
            </StatusChip>
          ) : printOnly ? (
            <StatusChip tone="warning" icon={AlertTriangle}>
              শুধু প্রিন্ট
            </StatusChip>
          ) : null}
          {unanswered > 0 && (
            <StatusChip tone="warning" icon={AlertTriangle} onClick={p.onOpenAnswers}>
              {bn(unanswered)}টা প্রশ্নের উত্তর নেই · এখনই দিন
            </StatusChip>
          )}
        </div>
      </Card>
      <div className="flex gap-2 overflow-x-auto pb-1 lg:hidden">
        <StatusChip tone="neutral">{bn(qCount)} প্রশ্ন</StatusChip>
        <StatusChip tone={printOnly ? "warning" : "neutral"}>
          {bn(cfg.setCount)} সেট{printOnly ? " · শুধু প্রিন্ট" : ""}
        </StatusChip>
        <StatusChip tone="neutral">{minutes ? `${bn(minutes)} মি. সময়` : cfg.duration}</StatusChip>
        {unanswered > 0 && (
          <StatusChip tone="warning" onClick={p.onOpenAnswers}>
            {bn(unanswered)}টা উত্তর বাকি
          </StatusChip>
        )}
      </div>

      {problems.filter((x) => x.code === "sets").map((x) => (
        <Notice
          key={x.code}
          tone="warning"
          icon={AlertTriangle}
          action={
            <Btn onClick={() => up("setCount", MAX_OMR_SETS)} className="bg-card">
              ৪টা সেট করুন
            </Btn>
          }
        >
          {x.message}
        </Notice>
      ))}
      {problems
        .filter((x) => x.code === "labels" || x.code === "questions")
        .map((x) => (
          <Notice key={x.code} tone="warning" icon={AlertTriangle}>
            {x.message}
          </Notice>
        ))}

      <div className="grid gap-4 lg:grid-cols-[minmax(340px,400px)_minmax(0,1fr)]">
        {/* settings */}
        <Card className="order-2 overflow-hidden lg:order-1 lg:self-start">
          <Section
            title="পরীক্ষার তথ্য"
            summary={`${cfg.title} · ${bn(marks)} নম্বর করে${negative ? ` · ভুলে ${bnNum(negative)} কাটা` : ""}`}
            open={open.info}
            onToggle={() => toggle("info")}
          >
            <Field label="পরীক্ষার নাম">
              {(id) => <input id={id} className={inputCls} value={rawCfg.title} onChange={(e) => up("title", e.target.value)} />}
            </Field>
            <div className="flex flex-wrap gap-2">
              {TITLE_KINDS.map((k) => (
                <Chip key={k.id} on={kind === k.id} onClick={() => up("title", titleFor(k.name, p.chapters))}>
                  {k.chip}
                </Chip>
              ))}
            </div>
            <Field label="প্রতিষ্ঠান">
              {(id) => <input id={id} className={inputCls} value={rawCfg.institution} placeholder={DEFAULT_INSTITUTION} onChange={(e) => up("institution", e.target.value)} />}
            </Field>
            {editPlace ? (
              <div className="grid grid-cols-2 gap-3">
                <Field label="শ্রেণি">{(id) => <input id={id} className={inputCls} value={rawCfg.className} onChange={(e) => up("className", e.target.value)} />}</Field>
                <Field label="বিষয়">{(id) => <input id={id} className={inputCls} value={rawCfg.subject} onChange={(e) => up("subject", e.target.value)} />}</Field>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-xl bg-sunken px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold text-text">{[cfg.className, cfg.subject].filter(Boolean).join(" · ") || "শ্রেণি আর বিষয় দেওয়া নেই"}</p>
                  <p className="text-sm text-muted">বাছাই করা প্রশ্ন থেকে নেওয়া</p>
                </div>
                <button type="button" aria-label="শ্রেণি আর বিষয় বদলান" onClick={() => setEditPlace(true)} className="grid h-12 w-12 place-items-center rounded-xl text-primary hover:bg-card sm:h-10 sm:w-10">
                  <Pencil className="h-4 w-4" />
                </button>
              </div>
            )}
            <div className="space-y-2">
              <p className="text-sm font-semibold text-muted">সময়</p>
              <div className="flex flex-wrap gap-2">
                {Array.from(new Set([Math.max(5, qCount), ...DURATION_PRESETS])).map((m) => (
                  <Chip
                    key={m}
                    on={!otherTime && minutes === m}
                    onClick={() => {
                      setOtherTime(false);
                      up("duration", minutesText(m));
                    }}
                  >
                    {minutesText(m)}
                  </Chip>
                ))}
                <Chip on={otherTime || (minutes !== null && ![Math.max(5, qCount), ...DURATION_PRESETS].includes(minutes)) || minutes === null} onClick={() => setOtherTime(true)}>
                  অন্য…
                </Chip>
              </div>
              {(otherTime || minutes === null || ![Math.max(5, qCount), ...DURATION_PRESETS].includes(minutes)) && (
                <input aria-label="সময়" className={inputCls} value={rawCfg.duration} placeholder="যেমন: ১ ঘণ্টা ১০ মিনিট" onChange={(e) => up("duration", e.target.value)} />
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <p className="text-sm font-semibold text-muted">প্রতি প্রশ্নে নম্বর</p>
                <div className="flex flex-wrap gap-2">
                  {MARK_PRESETS.map((m) => (
                    <Chip key={m} on={marks === m} onClick={() => up("marksPerQuestion", m)}>
                      {bn(m)}
                    </Chip>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold text-muted">ভুলে কাটা</p>
                <div className="flex flex-wrap gap-2">
                  {NEGATIVE_PRESETS.map((m) => (
                    <Chip key={m} on={negative === m} onClick={() => up("negativeMarks", m)}>
                      {m === 0 ? "কাটা নেই" : bnNum(m)}
                    </Chip>
                  ))}
                </div>
              </div>
            </div>
            <p className="text-sm text-muted">
              পূর্ণমান নিজে হিসাব হয়: {bn(qCount)} × {bnNum(marks)} = {bnNum(fullMarksOf(qCount, marks))}
            </p>
          </Section>

          <Section
            title="সেট"
            summary={`${bn(cfg.setCount)}টা সেট · ${cfg.shuffleQuestions !== false ? "প্রশ্ন" : ""}${cfg.shuffleQuestions !== false && cfg.shuffleOptions ? " ও " : ""}${cfg.shuffleOptions ? "অপশন" : ""}${cfg.shuffleQuestions !== false || cfg.shuffleOptions ? " এলোমেলো" : "এলোমেলো নেই"}`}
            open={open.sets}
            onToggle={() => toggle("sets")}
          >
            <Segmented
              label="কয়টা সেট"
              value={cfg.setCount > MAX_OMR_SETS ? 0 : cfg.setCount}
              onChange={(n) => {
                setMoreSets(false);
                up("setCount", n);
              }}
              options={[1, 2, 3, 4].map((n) => ({ value: n, label: bn(n) }))}
            />
            <p className="text-sm text-muted">OMR শিটে সর্বোচ্চ ৪টা সেট (ক খ গ ঘ) থাকে</p>
            {moreSets || cfg.setCount > MAX_OMR_SETS ? (
              <Field label="শুধু প্রিন্টের জন্য আরও সেট">
                {(id) => (
                  <select id={id} className={inputCls} value={cfg.setCount} onChange={(e) => up("setCount", Number(e.target.value))}>
                    {Array.from({ length: MAX_PRINT_SETS }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {bn(n)}টা সেট{n > MAX_OMR_SETS ? " (শুধু প্রিন্ট)" : ""}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ) : (
              <button type="button" onClick={() => setMoreSets(true)} className="min-h-12 text-[15px] font-semibold text-primary hover:underline sm:min-h-0">
                ৪টার বেশি সেট লাগবে?
              </button>
            )}
            <div>
              <Check checked={cfg.shuffleQuestions !== false} onChange={(v) => up("shuffleQuestions", v)}>
                প্রশ্নের ক্রম এলোমেলো
              </Check>
              <Check checked={cfg.shuffleOptions} onChange={(v) => up("shuffleOptions", v)}>
                অপশন (ক খ গ ঘ) এলোমেলো
              </Check>
              <Check checked={cfg.firstSetOriginal} onChange={(v) => up("firstSetOriginal", v)}>
                সেট {cfg.setLabels === "bn" ? "ক" : "১"} আসল ক্রমে রাখো
              </Check>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-semibold text-muted">সেটের নাম</p>
              <Segmented
                label="সেটের নাম"
                value={cfg.setLabels}
                onChange={(v) => up("setLabels", v)}
                options={[
                  { value: "bn", label: "ক, খ, গ, ঘ" },
                  { value: "num", label: "১, ২, ৩, ৪" },
                ]}
              />
            </div>
          </Section>

          <Section
            title="কাগজের চেহারা"
            summary={`${bn(cfg.columns)} কলাম · ${cfg.fitOnePage ? "এক পাতায়" : `লেখা ${bn(cfg.sizePct)}%`}`}
            open={open.look}
            onToggle={() => toggle("look")}
          >
            <Segmented
              label="কলাম"
              value={cfg.columns}
              onChange={(v) => up("columns", v)}
              options={[
                { value: 1, label: "১ কলাম" },
                { value: 2, label: "২ কলাম" },
                { value: 3, label: "৩ কলাম" },
              ]}
            />
            {roomLeft && (
              <p className="-mt-1 text-sm text-muted">
                প্রশ্নগুলো কলামের চওড়ায় আর বড় হতে পারছে না, তাই পাতার নিচে জায়গা থাকছে। {bn(cfg.columns - 1)} কলামে লেখা বড় হবে।
              </p>
            )}
            <div>
              <Check
                checked={cfg.fitOnePage}
                onChange={(v) => up("fitOnePage", v)}
                hint={cfg.fitOnePage && sizePct ? `লেখার সাইজ নিজে ঠিক হচ্ছে: এখন ${bn(sizePct)}%` : undefined}
              >
                সব প্রশ্ন এক পাতায় আঁটাও
              </Check>
              {!cfg.fitOnePage && (
                <Field label="লেখার সাইজ">
                  {(id) => (
                    <select id={id} className={inputCls} value={cfg.sizePct} onChange={(e) => up("sizePct", Number(e.target.value))}>
                      {[80, 90, 100, 110, 120].map((n) => (
                        <option key={n} value={n}>
                          {bn(n)}%
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
            </div>
            <details className="group rounded-xl border border-line">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-[15px] font-semibold text-text">
                উদ্দীপকের উপরের লাইন
                <span aria-hidden className="text-muted transition-transform duration-220 group-open:rotate-180">
                  ⌄
                </span>
              </summary>
              <div className="space-y-3 px-4 pb-4">
                <input aria-label="উদ্দীপকের উপরের লাইন" className={inputCls} value={rawCfg.stimulusText} onChange={(e) => up("stimulusText", e.target.value)} />
                <p className="text-sm text-muted">
                  {"{q}"} জায়গায় প্রশ্ন নম্বর বসে। কাগজে দেখাবে: <span className="text-text">{stimSample}</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {STIMULUS_PRESETS.map((t) => (
                    <Chip key={t} on={cfg.stimulusText === t} onClick={() => up("stimulusText", t)} className="text-left">
                      {t.replace("{q}", "…")}
                    </Chip>
                  ))}
                </div>
              </div>
            </details>
            <details className="group rounded-xl border border-line">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-[15px] font-semibold text-text">
                নির্দেশনার লাইন
                <span aria-hidden className="text-muted transition-transform duration-220 group-open:rotate-180">
                  ⌄
                </span>
              </summary>
              <div className="space-y-3 px-4 pb-4">
                <textarea
                  aria-label="নির্দেশনার লাইন"
                  rows={2}
                  className={cx(inputCls, "py-2")}
                  value={cfg.instruction ?? ""}
                  onChange={(e) => {
                    p.setAutoInstruction(false);
                    up("instruction", e.target.value);
                  }}
                />
                {p.autoInstruction ? (
                  <p className="text-sm text-muted">নম্বর বদলালে এই লাইন নিজে বদলায়।</p>
                ) : (
                  <button type="button" onClick={() => p.setAutoInstruction(true)} className="min-h-12 text-[15px] font-semibold text-primary hover:underline sm:min-h-0">
                    নম্বর অনুযায়ী নিজে লিখতে দাও
                  </button>
                )}
              </div>
            </details>
          </Section>
        </Card>

        {/* preview */}
        <Card className="order-1 min-w-0 overflow-hidden lg:order-2">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
            <div role="tablist" aria-label="কোন সেট দেখবেন" className="flex flex-wrap gap-1 rounded-xl bg-sunken p-1">
              {(codes.length ? codes : Array.from({ length: Math.min(cfg.setCount, MAX_PRINT_SETS) }, (_, i) => (cfg.setLabels === "bn" ? "কখগঘঙচছজ"[i] : bn(i + 1)))).map((c, i) => (
                <button
                  key={c}
                  role="tab"
                  type="button"
                  aria-selected={setIdx === i}
                  onClick={() => setTab(i)}
                  className={cx("min-h-12 rounded-lg px-4 text-base font-semibold transition-colors duration-150 sm:min-h-10", setIdx === i ? "bg-card text-primary shadow-card" : "text-muted hover:text-text")}
                >
                  সেট {c}
                </button>
              ))}
              <button
                role="tab"
                type="button"
                aria-selected={setIdx === -1}
                onClick={() => setTab(-1)}
                className={cx("min-h-12 rounded-lg px-4 text-base font-semibold transition-colors duration-150 sm:min-h-10", setIdx === -1 ? "bg-card text-primary shadow-card" : "text-muted hover:text-text")}
              >
                উত্তরমালা
              </button>
            </div>
            <p className="ml-auto flex items-center gap-2 text-sm text-muted" aria-live="polite">
              {building ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin text-primary" aria-hidden />
                  সেট {build.code} বানাচ্ছি · {bn(build.at)}/{bn(build.total)}
                </>
              ) : (
                <>
                  <span aria-hidden className="h-2 w-2 rounded-full bg-success" />
                  সেটিং বদলালে প্রিভিউ নিজে বদলায়
                </>
              )}
            </p>
          </div>

          <div className="bg-sunken p-4 sm:p-6">
            {build.status === "error" ? (
              <div className="mx-auto max-w-md py-12 text-center">
                <p className="text-lg font-bold text-text">সেট {build.code} বানানো যায়নি</p>
                <p className="mt-1 text-[15px] text-muted">কোনো প্রশ্নের ছবি আনা যায়নি, বা ব্রাউজার থেমে গেছে। ইন্টারনেট দেখে আবার চেষ্টা করুন।</p>
                <Btn variant="primary" icon={RefreshCw} className="mt-4" onClick={p.onRetry}>
                  আবার চেষ্টা করুন
                </Btn>
              </div>
            ) : !sets || !keyPage ? (
              <PaperSkeleton label={building ? `সেট ${build.code} বানাচ্ছি · ${bn(build.at)}/${bn(build.total)}` : "প্রিভিউ বানাচ্ছি"} />
            ) : setIdx === -1 ? (
              <div className={cx("transition-opacity duration-220", building && "opacity-60")}>
                <AnswerKeyTable sets={sets} />
              </div>
            ) : (
              <>
                <div className={cx("mx-auto hidden max-w-[820px] space-y-4 transition-opacity duration-220 sm:block", building && "opacity-60")}>
                  {pages.map((u, i) => (
                     
                    <img key={i} src={u} alt={`সেট ${cur?.code}, পৃষ্ঠা ${bn(i + 1)}`} className="block w-full rounded bg-card shadow-paper" />
                  ))}
                </div>
                <button type="button" onClick={() => setZoom(true)} className={cx("relative mx-auto block w-48 sm:hidden", building && "opacity-60")} aria-label="প্রিভিউ বড় করে দেখুন">
                  { }
                  <img src={pages[0]} alt="" className="block w-full rounded bg-card shadow-paper" />
                  <span className="mt-2 flex items-center justify-center gap-1 text-sm font-semibold text-primary">
                    <ZoomIn className="h-4 w-4" aria-hidden /> চাপলে বড় হবে
                  </span>
                </button>
              </>
            )}
          </div>
        </Card>
      </div>

      {/* the one main action, always in reach */}
      <div className="sticky bottom-0 z-30 -mx-6 -mb-8 border-t border-line bg-card/95 shadow-sheet backdrop-blur supports-[backdrop-filter]:bg-card/85">
        <div className="flex flex-wrap items-center gap-3 px-6 py-3">
          <p className="hidden min-w-0 flex-1 text-[15px] text-muted md:block">
            {cur ? `সেট ${cur.code} দেখছেন` : "উত্তরমালা দেখছেন"} · {bn(sets?.length ?? cfg.setCount)}টা সেট{totalPages ? `, মোট ${bn(totalPages)} পৃষ্ঠা + উত্তরমালা` : ""}
          </p>
          <div className="flex w-full flex-wrap items-center justify-end gap-2 md:w-auto">
            <Btn variant="ghost" icon={Shuffle} className="hidden sm:inline-flex" disabled={!ready} onClick={() => (p.linked ? setConfirmShuffle(true) : reshuffle())}>
              নতুন করে এলোমেলো
            </Btn>
            <Btn icon={FileDown} className="hidden sm:inline-flex" disabled={!ready} busy={busy} onClick={pdf}>
              {cur ? `সেট ${cur.code} PDF` : "উত্তরমালা PDF"}
            </Btn>
            <Btn variant="primary" icon={ArrowRight} className="flex-1 sm:flex-none" disabled={!ready} onClick={p.onNext}>
              পরের ধাপ: প্রিন্ট ও যুক্ত করা
            </Btn>
          </div>
        </div>
      </div>

      <Sheet
        open={zoom}
        wide
        title={cur ? `সেট ${cur.code}` : "উত্তরমালা"}
        onClose={() => setZoom(false)}
        footer={
          <Btn onClick={() => setZoom(false)}>
            বন্ধ করুন
          </Btn>
        }
      >
        <div className="space-y-4">
          {pages.map((u, i) => (
             
            <img key={i} src={u} alt={`পৃষ্ঠা ${bn(i + 1)}`} className="block w-full rounded bg-card shadow-paper" />
          ))}
        </div>
      </Sheet>

      <ConfirmDialog
        open={confirmShuffle}
        title="নতুন করে এলোমেলো করবেন?"
        confirm="এলোমেলো করুন"
        onCancel={() => setConfirmShuffle(false)}
        onConfirm={reshuffle}
      >
        এই সেটগুলো {p.linked?.examName ?? "পরীক্ষা"}-এর সাথে যুক্ত। নতুন করে এলোমেলো করলে প্রশ্নের ক্রম বদলাবে, তাই আবার যুক্ত করতে হবে আর পুরনো প্রিন্ট বাতিল হবে।
      </ConfirmDialog>
    </div>
  );
}

function PaperSkeleton({ label }: { label: string }) {
  return (
    <div className="mx-auto max-w-[620px]" aria-busy="true">
      <div className="aspect-[210/297] w-full rounded bg-card p-6 shadow-paper sm:p-10">
        <Skeleton className="mx-auto h-6 w-1/2" />
        <Skeleton className="mx-auto mt-3 h-4 w-1/3" />
        <Skeleton className="mt-6 h-8 w-full" />
        <div className="mt-6 grid grid-cols-2 gap-6">
          {[0, 1].map((c) => (
            <div key={c} className="space-y-4">
              {[0, 1, 2, 3, 4].map((r) => (
                <div key={r} className="space-y-2">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-4/5" />
                  <Skeleton className="h-3 w-3/5" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <p className="mt-3 text-center text-[15px] font-semibold text-muted">{label}</p>
    </div>
  );
}
