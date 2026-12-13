"use client";
import React, { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Upload } from "lucide-react";
import { Modal } from "./Modal";
import { EMPTY_PLACEMENT, PlacementPicker, type PlacementValue } from "./PlacementPicker";
import { saveItemsToBank } from "../../lib/cloud";
import { deleteItems, listItems } from "../../lib/store";
import { toBn } from "../../lib/layout";
import type { BankItem } from "../../lib/types";
import type { Taxonomy } from "@/lib/question-bank/model";

interface Props {
  taxonomy: Taxonomy | null;
  reloadTaxonomy: () => Promise<unknown>;
  onClose: () => void;
  onImported: () => void;
}

/**
 * Moves questions from the old bank that lived only in this browser into the
 * shared bank. Each paper is chosen on its own; the place in the bank is picked once.
 */
export function ImportOld({ taxonomy, reloadTaxonomy, onClose, onImported }: Props) {
  const [items, setItems] = useState<BankItem[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [place, setPlace] = useState<PlacementValue>(EMPTY_PLACEMENT);
  const [removeAfter, setRemoveAfter] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    listItems()
      .then(setItems)
      .catch(() => setItems([]));
  }, []);

  const groups = useMemo(() => {
    const m = new Map<string, BankItem[]>();
    (items ?? []).forEach((it) => {
      const k = it.source || "নাম ছাড়া";
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(it);
    });
    return Array.from(m.entries());
  }, [items]);

  const count = (list: BankItem[]) => list.reduce((s, it) => s + it.questions.length, 0);

  const run = async () => {
    if (!place.classId || !place.subjectId) {
      toast.error("কোন শ্রেণি আর বিষয়ে রাখবেন, বাছাই করুন।");
      return;
    }
    const chosen = groups.filter(([k]) => sel.has(k));
    let total = 0;
    try {
      for (const [source, list] of chosen) {
        setBusy(`"${source}" আনছি...`);
        const res = await saveItemsToBank(
          list,
          {
            sourceName: source,
            origin: "IMPORT",
            pageCount: null,
            qtype: "MCQ",
            placement: { classId: place.classId, subjectId: place.subjectId, chapterId: place.chapterId, topicId: place.topicId },
            labels: { difficulty: null, tags: [] },
          },
          (t) => setBusy(`"${source}": ${t}`)
        );
        total += res.questionCount;
        if (removeAfter) await deleteItems(list.map((i) => i.id));
      }
      toast.success(`${toBn(total)}টা প্রশ্ন নতুন ব্যাংকে এসেছে।`);
      onImported();
      void reloadTaxonomy();
      onClose();
    } catch (err) {
      toast.error((err instanceof Error ? err.message : "আনা যায়নি।") + (total ? ` এর আগে ${toBn(total)}টা এসে গেছে।` : ""));
      if (total) onImported();
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal title="এই ব্রাউজারের পুরনো প্রশ্ন আনা" onClose={onClose} wide>
      {!items ? (
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" />
      ) : !groups.length ? (
        <p className="text-sm text-muted">এই ব্রাউজারে আগের কোনো প্রশ্ন রাখা নেই।</p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">আগে প্রশ্নগুলো শুধু এই ব্রাউজারে থাকত। যেগুলো আনতে চান বাছাই করুন, তারপর ব্যাংকের কোথায় যাবে বলুন।</p>
          <div className="space-y-1.5">
            {groups.map(([source, list]) => (
              <label key={source} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={sel.has(source)}
                  onChange={(e) =>
                    setSel((s) => {
                      const n = new Set(s);
                      if (e.target.checked) n.add(source);
                      else n.delete(source);
                      return n;
                    })
                  }
                  className="h-4 w-4"
                />
                <span className="font-bold">{source}</span>
                <span className="text-xs text-muted">
                  {[list[0].className, list[0].subject, list[0].chapter && `অধ্যায় ${list[0].chapter}`].filter(Boolean).join(" · ")} · {toBn(count(list))}টা প্রশ্ন
                </span>
              </label>
            ))}
          </div>
          <PlacementPicker taxonomy={taxonomy} value={place} onChange={setPlace} onAdded={reloadTaxonomy} compact />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={removeAfter} onChange={(e) => setRemoveAfter(e.target.checked)} className="h-4 w-4" />
            আনার পর এই ব্রাউজারের কপি মুছে দাও
          </label>
          <div className="flex justify-end">
            <button type="button" disabled={!!busy || !sel.size} onClick={run} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} {busy ?? "ব্যাংকে আনো"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
