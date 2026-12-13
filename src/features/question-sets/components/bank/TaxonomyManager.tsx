"use client";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { Check, ChevronDown, ChevronRight, Pencil, Plus, Trash2, X } from "lucide-react";
import { Modal } from "./Modal";
import { deleteTaxonomyNodeAction, saveTaxonomyNodeAction } from "@/app/actions/question-bank";
import { TAXONOMY_LABEL, chapterLabel, type Taxonomy, type TaxonomyLevel, type TaxonomyNode } from "@/lib/question-bank/model";
import { toBn } from "../../lib/layout";
import { toAscii } from "./QuestionEditor";

const CHILD: Record<TaxonomyLevel, TaxonomyLevel | null> = { class: "subject", subject: "chapter", chapter: "topic", topic: null };
const LIST: Record<TaxonomyLevel, keyof Taxonomy> = { class: "classes", subject: "subjects", chapter: "chapters", topic: "topics" };

/** The whole tree: add, rename or remove a class, subject, chapter or topic. */
export function TaxonomyManager({ taxonomy, reload, onClose }: { taxonomy: Taxonomy | null; reload: () => Promise<unknown>; onClose: () => void }) {
  return (
    <Modal title="শ্রেণি, বিষয়, অধ্যায় আর টপিক সাজানো" onClose={onClose} wide>
      {!taxonomy ? null : (
        <div className="space-y-1">
          <p className="mb-2 text-xs text-muted">যেটাতে প্রশ্ন বা নিচে কিছু আছে, সেটা মোছা যায় না। আগে প্রশ্নগুলো অন্য জায়গায় সরান।</p>
          <Children level="class" parentId={null} taxonomy={taxonomy} reload={reload} depth={0} />
        </div>
      )}
    </Modal>
  );
}

function Children({ level, parentId, taxonomy, reload, depth }: { level: TaxonomyLevel; parentId: string | null; taxonomy: Taxonomy; reload: () => Promise<unknown>; depth: number }) {
  const nodes = taxonomy[LIST[level]].filter((n) => n.parentId === parentId);
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-1" style={{ marginLeft: depth ? 16 : 0 }}>
      {nodes.map((n) => (
        <NodeRow key={n.id} level={level} node={n} taxonomy={taxonomy} reload={reload} depth={depth} />
      ))}
      {adding ? (
        <NameForm
          level={level}
          initial={{ name: "", chapterNo: null }}
          onCancel={() => setAdding(false)}
          onSubmit={async (name, chapterNo) => {
            const res = await saveTaxonomyNodeAction({ level, parentId, name, chapterNo });
            if (!res.success) {
              toast.error(res.message);
              return false;
            }
            await reload();
            setAdding(false);
            return true;
          }}
        />
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-1 px-2 py-1 text-xs font-bold text-primary hover:underline">
          <Plus className="h-3 w-3" /> নতুন {TAXONOMY_LABEL[level]}
        </button>
      )}
    </div>
  );
}

function NodeRow({ level, node, taxonomy, reload, depth }: { level: TaxonomyLevel; node: TaxonomyNode; taxonomy: Taxonomy; reload: () => Promise<unknown>; depth: number }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const child = CHILD[level];
  const childCount = child ? taxonomy[LIST[child]].filter((n) => n.parentId === node.id).length : 0;

  const remove = async () => {
    if (!window.confirm(`"${node.name}" মুছে ফেলবেন?`)) return;
    const res = await deleteTaxonomyNodeAction(level, node.id);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    toast.success("মুছে গেছে।");
    await reload();
  };

  return (
    <div>
      {editing ? (
        <NameForm
          level={level}
          initial={{ name: node.name, chapterNo: node.chapterNo }}
          onCancel={() => setEditing(false)}
          onSubmit={async (name, chapterNo) => {
            const res = await saveTaxonomyNodeAction({ level, id: node.id, name, chapterNo });
            if (!res.success) {
              toast.error(res.message);
              return false;
            }
            await reload();
            setEditing(false);
            return true;
          }}
        />
      ) : (
        <div className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-bg-soft">
          {child ? (
            <button type="button" onClick={() => setOpen((o) => !o)} aria-label={open ? "বন্ধ করো" : "খোলো"}>
              {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          ) : (
            <span className="w-4" />
          )}
          <span className="text-sm font-semibold">{level === "chapter" ? chapterLabel(node) : node.name}</span>
          <span className="text-xs text-muted">{toBn(node.questionCount)}টা প্রশ্ন</span>
          <span className="ml-auto flex gap-1">
            <button type="button" onClick={() => setEditing(true)} aria-label="নাম বদলাও" className="rounded p-1 hover:bg-white">
              <Pencil className="h-3.5 w-3.5" />
            </button>
            {!node.questionCount && !childCount && (
              <button type="button" onClick={remove} aria-label="মুছে ফেলো" className="rounded p-1 text-red-600 hover:bg-white">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </span>
        </div>
      )}
      {open && child && <Children level={child} parentId={node.id} taxonomy={taxonomy} reload={reload} depth={depth + 1} />}
    </div>
  );
}

function NameForm({
  level,
  initial,
  onSubmit,
  onCancel,
}: {
  level: TaxonomyLevel;
  initial: { name: string; chapterNo: number | null };
  onSubmit: (name: string, chapterNo: number | null) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [no, setNo] = useState(initial.chapterNo === null ? "" : toBn(initial.chapterNo));
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!name.trim()) return;
    const n = no.trim() ? Number(toAscii(no.trim())) : null;
    if (n !== null && (!Number.isInteger(n) || n < 0 || n > 999)) {
      toast.error("অধ্যায়ের নম্বরটা ঠিক করে লিখুন।");
      return;
    }
    setBusy(true);
    await onSubmit(name.trim(), level === "chapter" ? n : null);
    setBusy(false);
  };
  return (
    <div className="flex items-center gap-1 px-2 py-1">
      {level === "chapter" && <input value={no} onChange={(e) => setNo(e.target.value)} placeholder="নং" className="w-12 rounded-lg border border-border px-2 py-1 text-sm" />}
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void submit();
          if (e.key === "Escape") onCancel();
        }}
        placeholder={`${TAXONOMY_LABEL[level]}-এর নাম`}
        className="min-w-0 flex-1 rounded-lg border border-border px-2 py-1 text-sm"
      />
      <button type="button" disabled={busy} onClick={submit} aria-label="সেভ করো" className="rounded-lg bg-primary p-1.5 text-white disabled:opacity-50">
        <Check className="h-4 w-4" />
      </button>
      <button type="button" onClick={onCancel} aria-label="বাদ দাও" className="rounded-lg border border-border p-1.5">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
