"use client";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  Loader2,
  Shuffle,
  Trash2,
  Library,
  Search,
  FolderInput,
  Gauge,
  Tags,
  CheckCircle2,
  Plus,
  FolderTree,
  Download,
  RotateCcw,
} from "lucide-react";
import { QuestionCard } from "./bank/QuestionCard";
import { QuestionEditor } from "./bank/QuestionEditor";
import { ManualAdd } from "./bank/ManualAdd";
import { ImportOld } from "./bank/ImportOld";
import { TaxonomyManager } from "./bank/TaxonomyManager";
import { Modal } from "./bank/Modal";
import { EMPTY_PLACEMENT, PlacementPicker, type PlacementValue } from "./bank/PlacementPicker";
import { DifficultyPicker, TagsPicker } from "./bank/LabelsPicker";
import { cardsToItems } from "../lib/cloud";
import { listItems } from "../lib/store";
import { toBn } from "../lib/layout";
import type { BankItem } from "../lib/types";
import { bulkUpdateQuestionsAction, deleteQuestionsAction, listQuestionsAction, listUploadsAction } from "@/app/actions/question-bank";
import {
  DIFFICULTIES,
  DIFFICULTY_LABEL,
  QTYPES,
  QTYPE_LABEL,
  STATUSES,
  STATUS_LABEL,
  SUGGESTED_TAGS,
  type BankCard,
  type BankFilter,
  type BankQuestion,
  type BulkPatchInput,
  type Difficulty,
  type QStatus,
  type QType,
  type Taxonomy,
} from "@/lib/question-bank/model";

interface Props {
  refreshKey: number;
  taxonomy: Taxonomy | null;
  reloadTaxonomy: () => Promise<unknown>;
  onUse: (items: BankItem[]) => void;
  onUpload: () => void;
}

interface Filters {
  place: PlacementValue;
  chapterNone: boolean;
  qtype: QType | null;
  difficulty: Difficulty | null;
  status: QStatus | null;
  tag: string | null;
  uploadId: string | null;
  search: string;
}

const NO_FILTERS: Filters = { place: EMPTY_PLACEMENT, chapterNone: false, qtype: null, difficulty: null, status: null, tag: null, uploadId: null, search: "" };

type Bulk = "move" | "difficulty" | "addTags" | "removeTags" | null;
type Dialog = { kind: "edit"; q: BankQuestion } | { kind: "add" } | { kind: "import" } | { kind: "tree" } | null;
type BulkPatch = Omit<BulkPatchInput, "ids">;

/** Cards that continue across a page boundary (one passage) are joined into one. */
export function mergeCards(prev: BankCard[], next: BankCard[]): BankCard[] {
  const out = [...prev];
  const at = new Map(out.map((c, i) => [c.id, i]));
  for (const c of next) {
    const i = at.get(c.id);
    if (i === undefined) {
      at.set(c.id, out.length);
      out.push(c);
    } else {
      const seen = new Set(out[i].questions.map((q) => q.id));
      out[i] = {
        ...out[i],
        questions: [...out[i].questions, ...c.questions.filter((q) => !seen.has(q.id))].sort((a, b) => (a.stimulusOrder ?? 0) - (b.stimulusOrder ?? 0)),
      };
    }
  }
  return out;
}

export function BankView({ refreshKey, taxonomy, reloadTaxonomy, onUse, onUpload }: Props) {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [searchText, setSearchText] = useState("");
  const [cards, setCards] = useState<BankCard[] | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploads, setUploads] = useState<{ id: string; sourceName: string; questionCount: number }[]>([]);
  const [sel, setSel] = useState<Map<string, BankCard>>(new Map());
  const [bulk, setBulk] = useState<Bulk>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [working, setWorking] = useState(false);
  const [oldCount, setOldCount] = useState(0);
  const loadSeq = useRef(0);

  const query = useCallback(
    (p: number): BankFilter => ({
      classId: filters.place.classId,
      subjectId: filters.place.subjectId,
      chapterId: filters.chapterNone ? null : filters.place.chapterId,
      topicId: filters.chapterNone ? null : filters.place.topicId,
      chapterNone: filters.chapterNone,
      qtype: filters.qtype,
      difficulty: filters.difficulty,
      status: filters.status,
      tag: filters.tag,
      uploadId: filters.uploadId,
      search: filters.search,
      page: p,
    }),
    [filters]
  );

  const load = useCallback(
    async (p: number) => {
      const seq = ++loadSeq.current;
      setLoading(true);
      const res = await listQuestionsAction(query(p));
      if (seq !== loadSeq.current) return;
      setLoading(false);
      if (!res.success) {
        toast.error(res.message);
        if (p === 0) setCards([]);
        return;
      }
      setCards((prev) => (p === 0 || !prev ? res.data.cards : mergeCards(prev, res.data.cards)));
      setPage(p);
      setHasMore(res.data.hasMore);
    },
    [query]
  );

  useEffect(() => {
    void load(0);
  }, [load, refreshKey]);

  const loadSide = useCallback(() => {
    void listUploadsAction().then((r) => {
      if (r.success) setUploads(r.data);
    });
    listItems()
      .then((items) => setOldCount(items.reduce((s, it) => s + it.questions.length, 0)))
      .catch(() => setOldCount(0));
  }, []);
  useEffect(() => {
    loadSide();
  }, [loadSide, refreshKey]);

  // search after the teacher stops typing
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.search === searchText.trim() ? f : { ...f, search: searchText.trim() })), 400);
    return () => clearTimeout(t);
  }, [searchText]);

  const refresh = () => {
    void load(0);
    void reloadTaxonomy();
    loadSide();
  };

  const selCards = useMemo(() => Array.from(sel.values()), [sel]);
  const selIds = useMemo(() => selCards.flatMap((c) => c.questions.map((q) => q.id)), [selCards]);
  const shown = useMemo(() => cards ?? [], [cards]);
  const allShownSelected = shown.length > 0 && shown.every((c) => sel.has(c.id));
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  const toggle = (list: BankCard[], on: boolean) =>
    setSel((s) => {
      const n = new Map(s);
      list.forEach((c) => (on ? n.set(c.id, c) : n.delete(c.id)));
      return n;
    });

  const replaceQuestion = (q: BankQuestion) => {
    const fix = (c: BankCard) =>
      c.questions.some((x) => x.id === q.id) ? { ...c, questions: c.questions.map((x) => (x.id === q.id ? { ...q, parts: x.parts } : x)) } : c;
    setCards((cs) => cs && cs.map(fix));
    setSel((s) => new Map(Array.from(s.entries()).map(([k, c]) => [k, fix(c)])));
  };
  const dropQuestions = (ids: Set<string>) => {
    const fix = (list: BankCard[]) => list.map((c) => ({ ...c, questions: c.questions.filter((q) => !ids.has(q.id)) })).filter((c) => c.questions.length > 0);
    setCards((cs) => cs && fix(cs));
    setSel((s) => new Map(fix(Array.from(s.values())).map((c) => [c.id, c])));
  };

  const pickForPaper = () => {
    const { items, skipped } = cardsToItems(selCards, taxonomy);
    if (!items.length) {
      toast.error("বাছাই করা প্রশ্নের কোনোটা কাগজে বসানো যায় না। কাগজে এখন শুধু ছবিসহ MCQ বসে।");
      return;
    }
    if (skipped) toast(`${toBn(skipped)}টা প্রশ্ন বাদ গেল: সৃজনশীল আর ছবি ছাড়া প্রশ্ন এখনো কাগজে বসে না।`, { icon: "ℹ️", duration: 6000 });
    const noAnswer = items.flatMap((i) => i.questions).filter((q) => !q.answer).length;
    if (noAnswer) toast(`${toBn(noAnswer)}টা প্রশ্নের উত্তর দেওয়া নেই, উত্তরপত্রে ফাঁকা থাকবে।`, { icon: "⚠️", duration: 6000 });
    onUse(items);
  };

  const runBulk = async (patch: BulkPatch, done: string) => {
    setWorking(true);
    const res = await bulkUpdateQuestionsAction({ ids: selIds, ...patch });
    setWorking(false);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    toast.success(done + (res.data.keptDraft ? ` ${toBn(res.data.keptDraft)}টা খসড়াই রইল, কারণ উত্তর বা অধ্যায় নেই।` : ""), { duration: 6000 });
    setBulk(null);
    setSel(new Map());
    refresh();
  };

  const removeSelected = async () => {
    if (!selIds.length) return;
    if (!window.confirm(`${toBn(selIds.length)}টা প্রশ্ন ব্যাংক থেকে একেবারে মুছে যাবে। মুছবেন?`)) return;
    setWorking(true);
    const res = await deleteQuestionsAction(selIds);
    setWorking(false);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    toast.success(`${toBn(res.data.deleted)}টা প্রশ্ন মুছে গেছে।`);
    dropQuestions(new Set(selIds));
    setSel(new Map());
    refresh();
  };

  const totalInBank = taxonomy ? taxonomy.classes.reduce((s, c) => s + c.questionCount, 0) : null;
  const tagOptions = useMemo(() => {
    const set = new Set<string>(SUGGESTED_TAGS);
    shown.forEach((c) => c.questions.forEach((q) => q.tags.forEach((t) => set.add(t))));
    if (filters.tag) set.add(filters.tag);
    return Array.from(set);
  }, [shown, filters.tag]);

  return (
    <div className="space-y-4">
      {/* what to show */}
      <div className="space-y-3 rounded-2xl border border-border bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-bold text-text">
            <Library className="mr-1 inline h-4 w-4 text-primary" />
            প্রশ্ন ব্যাংক{totalInBank !== null && ` · মোট ${toBn(totalInBank)}টা প্রশ্ন`}
          </p>
          <div className="ml-auto flex flex-wrap gap-2">
            <SmallButton onClick={() => setDialog({ kind: "add" })} icon={Plus}>
              হাতে প্রশ্ন যোগ
            </SmallButton>
            <SmallButton onClick={onUpload} icon={FolderInput}>
              প্রশ্নপত্র আপলোড
            </SmallButton>
            <SmallButton onClick={() => setDialog({ kind: "tree" })} icon={FolderTree}>
              শ্রেণি-বিষয়-অধ্যায় সাজানো
            </SmallButton>
            {oldCount > 0 && (
              <SmallButton onClick={() => setDialog({ kind: "import" })} icon={Download}>
                পুরনো {toBn(oldCount)}টা প্রশ্ন আনো
              </SmallButton>
            )}
          </div>
        </div>
        <PlacementPicker
          taxonomy={taxonomy}
          value={filters.place}
          onChange={(place) => setFilters((f) => ({ ...f, place, chapterNone: place.chapterId ? false : f.chapterNone }))}
          onAdded={reloadTaxonomy}
          allowAdd={false}
          forFilter
          compact
        />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Select label="ধরন" value={filters.qtype} options={QTYPES.map((t) => [t, QTYPE_LABEL[t]])} onChange={(v) => setFilters((f) => ({ ...f, qtype: v as QType | null }))} />
          <Select label="কঠিনতা" value={filters.difficulty} options={DIFFICULTIES.map((d) => [d, DIFFICULTY_LABEL[d]])} onChange={(v) => setFilters((f) => ({ ...f, difficulty: v as Difficulty | null }))} />
          <Select label="অবস্থা" value={filters.status} options={STATUSES.map((s) => [s, STATUS_LABEL[s]])} onChange={(v) => setFilters((f) => ({ ...f, status: v as QStatus | null }))} />
          <Select label="ট্যাগ" value={filters.tag} options={tagOptions.map((t) => [t, t])} onChange={(tag) => setFilters((f) => ({ ...f, tag }))} />
          <Select
            label="কোন প্রশ্নপত্র থেকে"
            value={filters.uploadId}
            options={uploads.map((u) => [u.id, `${u.sourceName} (${toBn(u.questionCount)})`])}
            onChange={(uploadId) => setFilters((f) => ({ ...f, uploadId }))}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-0 flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted" />
            <input value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="প্রশ্নের লেখায় খুঁজুন" className="w-full rounded-lg border border-border py-2 pl-8 pr-3 text-sm" />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={filters.chapterNone}
              onChange={(e) => setFilters((f) => ({ ...f, chapterNone: e.target.checked, place: { ...f.place, chapterId: null, topicId: null } }))}
              className="h-4 w-4"
            />
            শুধু অধ্যায় ঠিক না হওয়াগুলো
          </label>
          {filtered && (
            <button
              type="button"
              onClick={() => {
                setFilters(NO_FILTERS);
                setSearchText("");
              }}
              className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" /> সব দেখাও
            </button>
          )}
        </div>
      </div>

      {/* what to do with the chosen ones */}
      <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-white/95 p-3 shadow-sm backdrop-blur">
        <p className="text-sm font-bold text-text">বাছাই করা {toBn(selIds.length)}টা</p>
        <button type="button" disabled={!shown.length} onClick={() => toggle(shown, !allShownSelected)} className="rounded-lg border border-border px-3 py-1.5 text-sm font-semibold hover:bg-bg-soft disabled:opacity-40">
          {allShownSelected ? "দেখানোগুলো বাদ দাও" : "দেখানো সব বাছাই"}
        </button>
        {sel.size > 0 && (
          <button type="button" onClick={() => setSel(new Map())} className="text-sm font-semibold text-muted hover:underline">
            বাছাই মুছে দাও
          </button>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <SmallButton disabled={!sel.size || working} onClick={() => setBulk("move")} icon={FolderInput}>
            সরাও
          </SmallButton>
          <SmallButton disabled={!sel.size || working} onClick={() => setBulk("difficulty")} icon={Gauge}>
            কঠিনতা
          </SmallButton>
          <SmallButton disabled={!sel.size || working} onClick={() => setBulk("addTags")} icon={Tags}>
            ট্যাগ যোগ
          </SmallButton>
          <SmallButton disabled={!sel.size || working} onClick={() => setBulk("removeTags")} icon={Tags}>
            ট্যাগ বাদ
          </SmallButton>
          <SmallButton disabled={!sel.size || working} onClick={() => void runBulk({ status: "READY" }, "প্রস্তুত করা হয়েছে।")} icon={CheckCircle2}>
            প্রস্তুত করো
          </SmallButton>
          <SmallButton disabled={!sel.size || working} onClick={removeSelected} icon={Trash2} danger>
            মুছে ফেলো
          </SmallButton>
          <button type="button" disabled={!sel.size || working} onClick={pickForPaper} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-sm font-bold text-white disabled:opacity-40">
            <Shuffle className="h-4 w-4" /> সেট বানাও
          </button>
        </div>
      </div>

      {cards === null ? (
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
      ) : !cards.length ? (
        <div className="rounded-2xl border border-dashed border-border bg-white p-10 text-center">
          <Library className="mx-auto mb-2 h-10 w-10 text-primary" />
          {filtered ? (
            <p className="font-bold text-text">এই বাছাইয়ে কোনো প্রশ্ন নেই</p>
          ) : (
            <>
              <p className="font-bold text-text">প্রশ্ন ব্যাংক এখনো খালি</p>
              <p className="mb-4 text-sm text-muted">প্রশ্নপত্র আপলোড করে উত্তর দিয়ে সেভ করলে, বা হাতে যোগ করলে এখানে জমা হবে।</p>
              <button type="button" onClick={onUpload} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white">
                প্রশ্নপত্র আপলোড করো
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="grid gap-2 md:grid-cols-2">
            {cards.map((c) => (
              <QuestionCard key={c.id} card={c} taxonomy={taxonomy} selected={sel.has(c.id)} onToggle={(on) => toggle([c], on)} onEdit={(q) => setDialog({ kind: "edit", q })} />
            ))}
          </div>
          {hasMore && (
            <div className="text-center">
              <button type="button" disabled={loading} onClick={() => void load(page + 1)} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold hover:bg-bg-soft disabled:opacity-50">
                {loading && <Loader2 className="h-4 w-4 animate-spin" />} আরও দেখাও
              </button>
            </div>
          )}
        </>
      )}

      {bulk && (
        <BulkDialog mode={bulk} count={selIds.length} taxonomy={taxonomy} reloadTaxonomy={reloadTaxonomy} working={working} onClose={() => setBulk(null)} onRun={runBulk} />
      )}
      {dialog?.kind === "edit" && (
        <QuestionEditor
          question={dialog.q}
          taxonomy={taxonomy}
          reloadTaxonomy={reloadTaxonomy}
          onClose={() => setDialog(null)}
          onSaved={replaceQuestion}
          onDeleted={(id) => dropQuestions(new Set([id]))}
        />
      )}
      {dialog?.kind === "add" && <ManualAdd taxonomy={taxonomy} reloadTaxonomy={reloadTaxonomy} initialPlace={filters.place} onClose={() => setDialog(null)} onAdded={refresh} />}
      {dialog?.kind === "import" && <ImportOld taxonomy={taxonomy} reloadTaxonomy={reloadTaxonomy} onClose={() => setDialog(null)} onImported={refresh} />}
      {dialog?.kind === "tree" && <TaxonomyManager taxonomy={taxonomy} reload={reloadTaxonomy} onClose={() => setDialog(null)} />}
    </div>
  );
}

function BulkDialog({
  mode,
  count,
  taxonomy,
  reloadTaxonomy,
  working,
  onClose,
  onRun,
}: {
  mode: Exclude<Bulk, null>;
  count: number;
  taxonomy: Taxonomy | null;
  reloadTaxonomy: () => Promise<unknown>;
  working: boolean;
  onClose: () => void;
  onRun: (patch: BulkPatch, done: string) => Promise<void>;
}) {
  const [place, setPlace] = useState<PlacementValue>(EMPTY_PLACEMENT);
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const n = toBn(count);
  const title = { move: `${n}টা প্রশ্ন অন্য জায়গায় সরানো`, difficulty: `${n}টা প্রশ্নের কঠিনতা`, addTags: `${n}টা প্রশ্নে ট্যাগ যোগ`, removeTags: `${n}টা প্রশ্ন থেকে ট্যাগ বাদ` }[mode];

  const run = () => {
    if (mode === "move") {
      if (!place.classId || !place.subjectId) {
        toast.error("শ্রেণি আর বিষয় বাছাই করুন।");
        return;
      }
      void onRun({ placement: { classId: place.classId, subjectId: place.subjectId, chapterId: place.chapterId, topicId: place.topicId } }, "সরানো হয়েছে।");
    } else if (mode === "difficulty") void onRun({ difficulty }, "কঠিনতা বসেছে।");
    else if (!tags.length) toast.error("অন্তত একটা ট্যাগ দিন।");
    else void onRun(mode === "addTags" ? { addTags: tags } : { removeTags: tags }, mode === "addTags" ? "ট্যাগ যোগ হয়েছে।" : "ট্যাগ বাদ গেছে।");
  };

  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-4">
        {mode === "move" && <PlacementPicker taxonomy={taxonomy} value={place} onChange={setPlace} onAdded={reloadTaxonomy} />}
        {mode === "difficulty" && <DifficultyPicker value={difficulty} onChange={setDifficulty} />}
        {(mode === "addTags" || mode === "removeTags") && <TagsPicker value={tags} onChange={setTags} />}
        <div className="flex justify-end">
          <button type="button" disabled={working} onClick={run} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
            {working && <Loader2 className="h-4 w-4 animate-spin" />} ঠিক আছে
          </button>
        </div>
      </div>
    </Modal>
  );
}

function SmallButton({
  onClick,
  icon: Icon,
  children,
  disabled,
  danger,
}: {
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-semibold disabled:opacity-40 ${danger ? "border-red-200 text-red-600 hover:bg-red-50" : "border-border hover:bg-bg-soft"}`}
    >
      <Icon className="h-4 w-4" /> {children}
    </button>
  );
}

function Select({ label, value, options, onChange }: { label: string; value: string | null; options: [string, string][]; onChange: (v: string | null) => void }) {
  return (
    <label className="grid min-w-0 gap-1 text-xs font-bold text-muted">
      {label}
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className="w-full min-w-0 rounded-lg border border-border bg-white px-2 py-2 text-sm font-medium text-text">
        <option value="">সব</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
