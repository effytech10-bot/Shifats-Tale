"use client";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FileUp, Loader2, Scissors, Trash2, Combine, SplitSquareVertical, PlusSquare, RefreshCw, ArrowRight, MousePointer2 } from "lucide-react";
import { BoxEditor, type BoxLabel } from "./BoxEditor";
import { autoHeadY, detectOnCanvas, loadFileAsCanvases, newId, orderBoxes, straighten } from "../lib/image";
import type { Box, PageDoc } from "../lib/types";
import { toBn } from "../lib/layout";
import { EMPTY_PLACEMENT, PlacementPicker, type PlacementValue } from "./bank/PlacementPicker";
import { DifficultyPicker, TagsPicker } from "./bank/LabelsPicker";
import type { Difficulty, Taxonomy } from "@/lib/question-bank/model";

export interface ExtractMeta {
  source: string;
  /** where the questions go in the bank */
  placement: PlacementValue;
  qtype: "MCQ" | "MCQ_MULTI";
  difficulty: Difficulty | null;
  tags: string[];
}

export const EMPTY_META: ExtractMeta = { source: "", placement: EMPTY_PLACEMENT, qtype: "MCQ", difficulty: null, tags: [] };

interface Props {
  pages: PageDoc[];
  setPages: React.Dispatch<React.SetStateAction<PageDoc[]>>;
  meta: ExtractMeta;
  setMeta: React.Dispatch<React.SetStateAction<ExtractMeta>>;
  taxonomy: Taxonomy | null;
  reloadTaxonomy: () => Promise<unknown>;
  onCrop: () => void;
}

const TYPE_LABEL: Record<Box["type"], string> = { question: "প্রশ্ন", stimulus: "উদ্দীপক", continuation: "আগের প্রশ্নের বাকি অংশ" };

export function ExtractView({ pages, setPages, meta, setMeta, taxonomy, reloadTaxonomy, onCrop }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [drawMode, setDrawMode] = useState(false);
  const [expected, setExpected] = useState<string>("");
  const [dragOver, setDragOver] = useState(false);

  const page = pages[active];

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files).filter((f) => /^image\//.test(f.type) || /\.pdf$/i.test(f.name) || f.type === "application/pdf");
      if (!list.length) {
        setError("JPG, PNG বা PDF ফাইল দাও।");
        return;
      }
      setError(null);
      const exp = Number(expected) > 0 ? Number(expected) : null;
      const out: PageDoc[] = [];
      try {
        for (const f of list) {
          setBusy(`${f.name} পড়ছি...`);
          const canvases = await loadFileAsCanvases(f);
          for (let i = 0; i < canvases.length; i++) {
            setBusy(`${f.name}${canvases.length > 1 ? ` (পেজ ${toBn(i + 1)})` : ""}: প্রশ্ন খুঁজছি...`);
            const { canvas, skew } = await straighten(canvases[i]);
            const { boxes, cols } = await detectOnCanvas(canvas, exp && list.length === 1 && canvases.length === 1 ? exp : null);
            const thumbScale = Math.min(1, 1800 / canvas.width);
            const t = document.createElement("canvas");
            t.width = Math.round(canvas.width * thumbScale);
            t.height = Math.round(canvas.height * thumbScale);
            t.getContext("2d")!.drawImage(canvas, 0, 0, t.width, t.height);
            out.push({
              id: newId("page"),
              name: canvases.length > 1 ? `${f.name} · ${i + 1}` : f.name,
              canvas,
              thumb: t.toDataURL("image/jpeg", 0.85),
              cols,
              boxes,
              skew,
            });
          }
        }
        setActive(pages.length);
        setPages((prev) => [...prev, ...out]);
        if (!meta.source && list[0]) setMeta((m) => ({ ...m, source: list[0].name.replace(/\.[^.]+$/, "") }));
      } catch (e) {
        console.error(e);
        setError("ফাইলটা পড়া গেল না। অন্য একটা JPG/PDF দিয়ে চেষ্টা করো।");
      } finally {
        setBusy(null);
      }
    },
    [expected, meta.source, pages.length, setMeta, setPages],
  );

  const redetect = async () => {
    if (!page) return;
    setBusy("আবার খুঁজছি...");
    const exp = Number(expected) > 0 ? Number(expected) : null;
    const { boxes, cols } = await detectOnCanvas(page.canvas, exp);
    setPages((ps) => ps.map((p) => (p.id === page.id ? { ...p, boxes, cols } : p)));
    setSelected(null);
    setBusy(null);
  };

  const setBoxes = (boxes: Box[]) => setPages((ps) => ps.map((p) => (p.id === page.id ? { ...p, boxes } : p)));

  // numbering across all pages
  const { labels, counts } = useMemo(() => {
    const labels: Record<string, BoxLabel> = {};
    let q = 0;
    let st = 0;
    for (const p of pages) {
      for (const b of orderBoxes(p)) {
        if (b.type === "question") labels[b.id] = { text: toBn(++q) };
        else if (b.type === "stimulus") {
          st++;
          labels[b.id] = { text: `উদ্দীপক→${toBn(b.groupSize)}` };
        } else labels[b.id] = { text: q ? `${toBn(q)} এর বাকি` : "বাকি অংশ", bad: !q };
      }
    }
    return { labels, counts: { q, st } };
  }, [pages]);

  const sel = page?.boxes.find((b) => b.id === selected) || null;
  const ordered = page ? orderBoxes(page) : [];

  const patchSel = (f: (b: Box) => Box) => sel && setBoxes(page.boxes.map((b) => (b.id === sel.id ? f(b) : b)));
  const deleteSel = useCallback(() => {
    if (!sel || !page) return;
    setPages((ps) => ps.map((p) => (p.id === page.id ? { ...p, boxes: p.boxes.filter((b) => b.id !== sel.id) } : p)));
    setSelected(null);
  }, [sel, page, setPages]);
  const splitSel = () => {
    if (!sel) return;
    const h1 = Math.round(sel.h / 2);
    const a: Box = { ...sel, h: h1 };
    const b: Box = { ...sel, id: newId("box"), y: sel.y + h1, h: sel.h - h1, numx: null };
    setBoxes(page.boxes.flatMap((x) => (x.id === sel.id ? [a, b] : [x])));
  };
  const mergeNext = () => {
    if (!sel) return;
    const i = ordered.findIndex((b) => b.id === sel.id);
    const nx = ordered[i + 1];
    if (!nx) return;
    const x = Math.min(sel.x, nx.x);
    const y = Math.min(sel.y, nx.y);
    const m: Box = { ...sel, x, y, w: Math.max(sel.x + sel.w, nx.x + nx.w) - x, h: Math.max(sel.y + sel.h, nx.y + nx.h) - y };
    setBoxes(page.boxes.filter((b) => b.id !== nx.id).map((b) => (b.id === sel.id ? m : b)));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if ((e.key === "Delete" || e.key === "Backspace") && sel) {
        e.preventDefault();
        deleteSel();
      }
      if (e.key === "Escape") {
        setSelected(null);
        setDrawMode(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, deleteSel]);

  const expN = Number(expected) || 0;
  const mismatch = expN > 0 && expN !== counts.q;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr]">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition ${dragOver ? "border-primary bg-primary/5" : "border-border bg-white hover:border-primary/60"}`}
        >
          {busy ? <Loader2 className="h-8 w-8 animate-spin text-primary" /> : <FileUp className="h-8 w-8 text-primary" />}
          <span className="font-bold text-text">{busy || "প্রশ্নপত্রের JPG, PNG বা PDF এখানে টেনে আনো"}</span>
          <span className="text-xs text-muted">অথবা ক্লিক করে বেছে নাও · একসাথে কয়েকটা পেজ দেওয়া যাবে</span>
          <input
            type="file"
            accept="image/*,application/pdf,.pdf"
            multiple
            className="hidden"
            disabled={!!busy}
            onChange={(e) => {
              if (e.target.files) handleFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <div className="space-y-3 rounded-2xl border border-border bg-white p-4">
          <Field label="প্রশ্নের উৎস/নাম" value={meta.source} onChange={(v) => setMeta((m) => ({ ...m, source: v }))} placeholder="যেমন: অধ্যায় ২ মডেল টেস্ট" />
          <p className="text-xs font-bold text-text">প্রশ্নগুলো ব্যাংকের কোথায় যাবে</p>
          <PlacementPicker taxonomy={taxonomy} value={meta.placement} onChange={(placement) => setMeta((m) => ({ ...m, placement }))} onAdded={reloadTaxonomy} />
          <div className="grid gap-1 text-xs font-bold text-muted">
            <span>প্রশ্নের ধরন</span>
            <div className="flex gap-1.5">
              {(["MCQ", "MCQ_MULTI"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={meta.qtype === t}
                  onClick={() => setMeta((m) => ({ ...m, qtype: t }))}
                  className={`rounded-full border px-3 py-1 text-xs font-bold ${meta.qtype === t ? "border-primary bg-primary text-white" : "border-border bg-white text-text"}`}
                >
                  {t === "MCQ" ? "সাধারণ MCQ" : "বহুপদী সমাপ্তিসূচক"}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-1 text-xs font-bold text-muted">
            <span>কঠিনতা (সব প্রশ্নে বসবে, পরে আলাদা করে বদলানো যাবে)</span>
            <DifficultyPicker value={meta.difficulty} onChange={(difficulty) => setMeta((m) => ({ ...m, difficulty }))} />
          </div>
          <div className="grid gap-1 text-xs font-bold text-muted">
            <span>ট্যাগ</span>
            <TagsPicker value={meta.tags} onChange={(tags) => setMeta((m) => ({ ...m, tags }))} />
          </div>
        </div>
      </div>
      {error && <p className="rounded-xl bg-red-50 px-4 py-2 text-sm font-semibold text-red-700">{error}</p>}

      {pages.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-white p-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-text">মোট প্রশ্ন কয়টা?</span>
              <input
                type="number"
                min={1}
                value={expected}
                onChange={(e) => setExpected(e.target.value)}
                className="w-20 rounded-lg border border-border px-2 py-1.5 text-sm"
                placeholder="২৫"
              />
              <button onClick={redetect} disabled={!!busy} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-semibold hover:bg-bg-soft">
                <RefreshCw className="h-4 w-4" /> এই পেজে আবার খোঁজো
              </button>
            </div>
            <div className={`rounded-lg px-3 py-1.5 text-sm font-bold ${mismatch ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>
              পাওয়া গেছে: {toBn(counts.q)}টা প্রশ্ন, {toBn(counts.st)}টা উদ্দীপক
              {mismatch && ` · তুমি বলেছ ${toBn(expN)}টা`}
            </div>
            {page && page.boxes.length === 0 && (
              <div className="rounded-lg bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-800">
                এই পেজে কোনো প্রশ্ন পাওয়া যায়নি। দরকার হলে &quot;নতুন বক্স আঁকো&quot; দিয়ে নিজে দাগাও।
              </div>
            )}
            <div className="ml-auto flex items-center gap-2">
              <button
                onClick={() => setDrawMode((d) => !d)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ${drawMode ? "bg-primary text-white" : "border border-border hover:bg-bg-soft"}`}
              >
                {drawMode ? <MousePointer2 className="h-4 w-4" /> : <PlusSquare className="h-4 w-4" />}
                {drawMode ? "আঁকা শেষ" : "নতুন বক্স আঁকো"}
              </button>
              <button onClick={onCrop} disabled={!counts.q} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-sm font-bold text-white disabled:opacity-50">
                <Scissors className="h-4 w-4" /> কাটো ও উত্তর দাও <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {pages.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {pages.map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setActive(i);
                    setSelected(null);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${i === active ? "bg-primary text-white" : "border border-border bg-white"}`}
                >
                  পেজ {toBn(i + 1)}
                </button>
              ))}
            </div>
          )}

          {page && (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
              <div className="overflow-hidden rounded-2xl border border-border bg-white p-2">
                <BoxEditor
                  page={page}
                  labels={labels}
                  selectedId={selected}
                  drawMode={drawMode}
                  onSelect={setSelected}
                  onChange={setBoxes}
                  onDrawn={() => setDrawMode(false)}
                />
              </div>
              <aside className="space-y-3 xl:sticky xl:top-4 xl:self-start">
                <div className="rounded-2xl border border-border bg-white p-4">
                  {sel ? (
                    <div className="space-y-3">
                      <p className="text-sm font-bold text-text">বাছাই করা বক্স: {labels[sel.id]?.text}</p>
                      <div className="grid gap-1.5">
                        {(Object.keys(TYPE_LABEL) as Box["type"][]).map((t) => (
                          <button
                            key={t}
                            onClick={() => patchSel((b) => ({ ...b, type: t, headY: t === "stimulus" ? (b.headY ?? autoHeadY(page, b)) : b.headY }))}
                            className={`rounded-lg px-3 py-1.5 text-left text-sm font-semibold ${sel.type === t ? "bg-primary text-white" : "border border-border hover:bg-bg-soft"}`}
                          >
                            {TYPE_LABEL[t]}
                          </button>
                        ))}
                      </div>
                      {sel.type === "stimulus" && (
                        <label className="flex items-center justify-between gap-2 text-sm font-semibold">
                          এই উদ্দীপকের প্রশ্ন কয়টা?
                          <select value={sel.groupSize} onChange={(e) => patchSel((b) => ({ ...b, groupSize: Number(e.target.value) }))} className="rounded-lg border border-border px-2 py-1">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <option key={n} value={n}>
                                {toBn(n)}টা
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {sel.type === "stimulus" && (
                        <p className="text-xs leading-relaxed text-muted">
                          কমলা দাগের উপরের অংশ (&ldquo;নিচের তথ্যের আলোকে ... নং প্রশ্নের উত্তর দাও&rdquo;) বাদ যাবে, সেটে নতুন নম্বরসহ এই লাইনটা বসবে। দাগটা টেনে ঠিক করো। উপরে কিছু বাদ দিতে না চাইলে দাগটা বক্সের একদম উপরে তুলে দাও।
                        </p>
                      )}
                      {sel.type === "question" && (
                        <p className="text-xs leading-relaxed text-muted">
                          সবুজ অংশটা পুরনো প্রশ্ন নম্বর, নতুন সেটে এটা মুছে নতুন নম্বর বসবে। ঠিক না হলে সবুজ দাগটা টেনে সরাও।
                          {sel.numx == null && " নম্বর খুঁজে পাওয়া যায়নি, বাঁ দিকের কিছু অংশ আপনা থেকে মোছা হবে।"}
                        </p>
                      )}
                      <div className="grid grid-cols-3 gap-1.5">
                        <IconBtn onClick={splitSel} icon={<SplitSquareVertical className="h-4 w-4" />} label="ভাগ করো" />
                        <IconBtn onClick={mergeNext} icon={<Combine className="h-4 w-4" />} label="পরেরটার সাথে জোড়ো" />
                        <IconBtn onClick={deleteSel} icon={<Trash2 className="h-4 w-4" />} label="মুছে ফেলো" danger />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 text-sm leading-relaxed text-muted">
                      <p className="font-bold text-text">কীভাবে ঠিক করবে</p>
                      <p>বক্সে ক্লিক করে বাছাই করো। ভেতরে টেনে সরাও, কোণার সাদা চৌকো টেনে বড়-ছোট করো।</p>
                      <p>কোনো প্রশ্ন বাদ পড়লে &ldquo;নতুন বক্স আঁকো&rdquo; চেপে মাউস টেনে বক্স বানাও।</p>
                      <p>Delete বাটনে বাছাই করা বক্স মুছবে।</p>
                    </div>
                  )}
                </div>
                <div className="rounded-2xl border border-border bg-white p-4 text-xs leading-relaxed text-muted">
                  <p className="mb-1 font-bold text-text">রঙের মানে</p>
                  <p>
                    <span className="font-bold text-red-600">লাল</span> = প্রশ্ন · <span className="font-bold text-orange-600">কমলা</span> = উদ্দীপক (→ কয়টা প্রশ্নের) ·{" "}
                    <span className="font-bold text-violet-600">বেগুনি ড্যাশ</span> = আগের প্রশ্নের বাকি অংশ (অন্য কলামে চলে গেলে)
                  </p>
                  {page.skew !== 0 && <p className="mt-2">পেজটা {toBn(Math.abs(page.skew))}° বাঁকা ছিল, সোজা করে নেওয়া হয়েছে।</p>}
                </div>
                <button
                  onClick={() => {
                    setPages((ps) => ps.filter((p) => p.id !== page.id));
                    setActive(0);
                    setSelected(null);
                  }}
                  className="w-full rounded-xl border border-border bg-white px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
                >
                  এই পেজটা বাদ দাও
                </button>
              </aside>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="grid min-w-0 gap-1 text-xs font-bold text-muted">
      {label}
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-full min-w-0 rounded-lg border border-border px-3 py-2 text-sm font-medium text-text" />
    </label>
  );
}

function IconBtn({ onClick, icon, label, danger }: { onClick: () => void; icon: React.ReactNode; label: string; danger?: boolean }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center gap-1 rounded-lg border px-1 py-2 text-[11px] font-semibold leading-tight ${danger ? "border-red-200 text-red-600 hover:bg-red-50" : "border-border hover:bg-bg-soft"}`}>
      {icon}
      {label}
    </button>
  );
}
