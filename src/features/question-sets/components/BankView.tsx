"use client";
import React, { useEffect, useMemo, useState } from "react";
import { Loader2, Shuffle, Trash2, Library, ChevronDown, ChevronRight } from "lucide-react";
import { PartImage } from "./PartImage";
import { deleteItems, listItems } from "../lib/store";
import { toBn } from "../lib/layout";
import type { BankItem } from "../lib/types";

interface Props {
  refreshKey: number;
  onUse: (items: BankItem[]) => void;
  onUpload: () => void;
}

export function BankView({ refreshKey, onUse, onUpload }: Props) {
  const [items, setItems] = useState<BankItem[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());

  useEffect(() => {
    listItems()
      .then(setItems)
      .catch(() => setItems([]));
  }, [refreshKey]);

  const groups = useMemo(() => {
    const m = new Map<string, BankItem[]>();
    (items || []).forEach((it) => {
      const k = it.source || "নাম ছাড়া";
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(it);
    });
    return Array.from(m.entries());
  }, [items]);

  const qCount = (list: BankItem[]) => list.reduce((s, it) => s + it.questions.length, 0);
  const selItems = (items || []).filter((it) => sel.has(it.id));
  const toggle = (ids: string[], on: boolean) =>
    setSel((s) => {
      const n = new Set(s);
      ids.forEach((id) => (on ? n.add(id) : n.delete(id)));
      return n;
    });

  const remove = async () => {
    if (!selItems.length) return;
    await deleteItems(selItems.map((i) => i.id));
    setSel(new Set());
    setItems(await listItems());
  };

  if (!items) return <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />;
  if (!items.length)
    return (
      <div className="rounded-2xl border border-dashed border-border bg-white p-10 text-center">
        <Library className="mx-auto mb-2 h-10 w-10 text-primary" />
        <p className="font-bold text-text">প্রশ্ন ব্যাংক এখনো খালি</p>
        <p className="mb-4 text-sm text-muted">প্রশ্নপত্র আপলোড করে, উত্তর দিয়ে সেভ করলে এখানে জমা হবে।</p>
        <button onClick={onUpload} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white">
          প্রশ্নপত্র আপলোড করো
        </button>
      </div>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-white p-3">
        <p className="text-sm font-bold text-text">
          ব্যাংকে মোট {toBn(qCount(items))}টা প্রশ্ন · বাছাই করা {toBn(qCount(selItems))}টা
        </p>
        <button onClick={() => toggle(items.map((i) => i.id), selItems.length !== items.length)} className="rounded-lg border border-border px-3 py-1.5 text-sm font-semibold hover:bg-bg-soft">
          {selItems.length === items.length ? "সব বাদ দাও" : "সব বাছাই করো"}
        </button>
        <div className="ml-auto flex gap-2">
          <button disabled={!selItems.length} onClick={remove} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40">
            <Trash2 className="h-4 w-4" /> মুছে ফেলো
          </button>
          <button disabled={!selItems.length} onClick={() => onUse(selItems)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-sm font-bold text-white disabled:opacity-40">
            <Shuffle className="h-4 w-4" /> বাছাই করা প্রশ্ন দিয়ে সেট বানাও
          </button>
        </div>
      </div>

      {groups.map(([source, list]) => {
        const ids = list.map((i) => i.id);
        const all = ids.every((id) => sel.has(id));
        const some = ids.some((id) => sel.has(id));
        const isOpen = open.has(source);
        const first = list[0];
        return (
          <div key={source} className="rounded-2xl border border-border bg-white">
            <div className="flex flex-wrap items-center gap-3 p-3">
              <input
                type="checkbox"
                checked={all}
                ref={(el) => {
                  if (el) el.indeterminate = some && !all;
                }}
                onChange={(e) => toggle(ids, e.target.checked)}
                className="h-5 w-5 accent-[var(--color-primary)]"
              />
              <button onClick={() => setOpen((o) => { const n = new Set(o); if (n.has(source)) n.delete(source); else n.add(source); return n; })} className="flex flex-1 items-center gap-2 text-left">
                {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                <span className="font-bold text-text">{source}</span>
                <span className="text-xs text-muted">
                  {[first.className, first.subject, first.chapter && `অধ্যায় ${first.chapter}`].filter(Boolean).join(" · ")} · {toBn(qCount(list))}টা প্রশ্ন
                </span>
              </button>
            </div>
            {isOpen && (
              <div className="grid gap-2 border-t border-border p-3 md:grid-cols-2">
                {list.map((it) => (
                  <label key={it.id} className={`flex cursor-pointer gap-2 rounded-xl border p-2 ${sel.has(it.id) ? "border-primary bg-primary/5" : "border-border"}`}>
                    <input type="checkbox" checked={sel.has(it.id)} onChange={(e) => toggle([it.id], e.target.checked)} className="mt-1 h-4 w-4 shrink-0" />
                    <div className="min-w-0 space-y-1 overflow-hidden">
                      {it.kind === "group" && <p className="text-[11px] font-bold text-orange-700">উদ্দীপক + {toBn(it.questions.length)}টা প্রশ্ন</p>}
                      {it.stimulus.slice(0, 1).map((p, i) => (
                        <PartImage key={i} part={p} className="max-h-40 object-contain object-left" />
                      ))}
                      {it.questions.map((q) => (
                        <div key={q.id} className="flex items-start gap-2">
                          <div className="min-w-0 flex-1">
                            <PartImage part={q.parts[0]} />
                          </div>
                          <span className={`shrink-0 rounded-full px-2 text-xs font-bold ${q.answer ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"}`}>{q.answer || "উত্তর নেই"}</span>
                        </div>
                      ))}
                    </div>
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
