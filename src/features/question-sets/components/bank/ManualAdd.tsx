"use client";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { ImagePlus, Loader2, Plus, X } from "lucide-react";
import { Modal } from "./Modal";
import { PlacementPicker, type PlacementValue } from "./PlacementPicker";
import { DifficultyPicker, TagsPicker } from "./LabelsPicker";
import { CqEditor, Input, Section, Toggle, toAscii, trimOptions } from "./QuestionEditor";
import { PartImage } from "../PartImage";
import { storeParts } from "../../lib/cloud";
import { addManualQuestionAction } from "@/app/actions/question-bank";
import { ANSWER_LETTERS, CQ_LABELS, QTYPES, QTYPE_LABEL, type CqPart, type Difficulty, type QType, type Taxonomy } from "@/lib/question-bank/model";
import type { Part } from "../../lib/types";

interface Props {
  taxonomy: Taxonomy | null;
  reloadTaxonomy: () => Promise<unknown>;
  initialPlace: PlacementValue;
  onClose: () => void;
  onAdded: () => void;
}

/** One question typed in by hand, with an optional picture (a CQ, or an MCQ that wasn't on a paper). */
export function ManualAdd({ taxonomy, reloadTaxonomy, initialPlace, onClose, onAdded }: Props) {
  const [qtype, setQtype] = useState<QType>("CQ");
  const [place, setPlace] = useState<PlacementValue>(initialPlace);
  const [text, setText] = useState("");
  const [image, setImage] = useState<Part | null>(null);
  const [options, setOptions] = useState(["", "", "", ""]);
  const [answer, setAnswer] = useState<number | null>(null);
  const [cq, setCq] = useState<CqPart[]>(CQ_LABELS.map((label, i) => ({ label, marks: [1, 2, 3, 4][i], text: "", hint: "" })));
  const [explanation, setExplanation] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [boardName, setBoardName] = useState("");
  const [boardYear, setBoardYear] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const isCq = qtype === "CQ";

  const pickImage = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("একটা ছবি বাছাই করুন।");
      return;
    }
    const src = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(r.error);
      r.readAsDataURL(file);
    });
    const img = new Image();
    img.src = src;
    await img.decode().catch(() => undefined);
    if (!img.naturalWidth) {
      toast.error("ছবিটা খোলা যায়নি।");
      return;
    }
    // a picture of one question is about half a page wide on the paper
    setImage({ src, w: img.naturalWidth, h: img.naturalHeight, pageWidth: img.naturalWidth * 2, numberW: 0, lineTop: 0, lineH: 0, opts: null });
  };

  const reset = () => {
    setText("");
    setImage(null);
    setOptions(["", "", "", ""]);
    setAnswer(null);
    setCq((list) => list.map((c) => ({ ...c, text: "", hint: "" })));
    setExplanation("");
  };

  const submit = async () => {
    if (!place.classId || !place.subjectId) {
      toast.error("শ্রেণি আর বিষয় বাছাই করুন।");
      return;
    }
    const year = boardYear.trim() ? Number(toAscii(boardYear.trim())) : null;
    if (year !== null && (!Number.isInteger(year) || year < 1990 || year > 2100)) {
      toast.error("বোর্ডের সালটা ঠিক করে লিখুন, যেমন ২০২৪।");
      return;
    }
    try {
      setBusy("ছবি রাখছি...");
      const parts = image ? await storeParts([image]) : [];
      setBusy("সেভ করছি...");
      const res = await addManualQuestionAction({
        qtype,
        placement: { classId: place.classId, subjectId: place.subjectId, chapterId: place.chapterId, topicId: place.topicId },
        labels: { difficulty, tags, boardName, boardYear: year },
        parts,
        questionText: text,
        options: isCq ? [] : trimOptions(options),
        answer: isCq ? null : answer,
        explanation,
        cqParts: isCq ? cq.filter((c) => c.text.trim() || c.hint.trim()) : [],
      });
      if (!res.success) throw new Error(res.message);
      toast.success("প্রশ্নটা ব্যাংকে উঠেছে।");
      onAdded();
      void reloadTaxonomy();
      if (again) reset();
      else onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "সেভ করা যায়নি।");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal title="হাতে প্রশ্ন যোগ করা" onClose={onClose} wide>
      <div className="space-y-4">
        <Section label="ধরন">
          <div className="flex flex-wrap gap-1.5">
            {QTYPES.map((t) => (
              <Toggle key={t} on={qtype === t} onClick={() => setQtype(t)}>
                {QTYPE_LABEL[t]}
              </Toggle>
            ))}
          </div>
        </Section>
        <Section label="ব্যাংকের কোথায়">
          <PlacementPicker taxonomy={taxonomy} value={place} onChange={setPlace} onAdded={reloadTaxonomy} compact />
        </Section>

        <Section label={isCq ? "উদ্দীপক" : "প্রশ্ন"}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
          {image ? (
            <div className="relative rounded-lg border border-border p-2">
              <PartImage part={image} />
              <button type="button" onClick={() => setImage(null)} aria-label="ছবি বাদ দাও" className="absolute right-1 top-1 rounded-full bg-white p-1 shadow">
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <label className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-border px-3 py-1.5 text-sm font-semibold text-muted hover:border-primary hover:text-primary">
              <ImagePlus className="h-4 w-4" /> ছবি দাও (ঐচ্ছিক)
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void pickImage(f);
                  e.target.value = "";
                }}
              />
            </label>
          )}
        </Section>

        {!isCq && (
          <>
            <Section label="অপশন">
              <div className="grid gap-2 sm:grid-cols-2">
                {options.map((o, i) => (
                  <label key={i} className="flex items-center gap-2 text-sm font-bold">
                    {ANSWER_LETTERS[i]}
                    <input
                      value={o}
                      onChange={(e) => setOptions((list) => list.map((x, j) => (j === i ? e.target.value : x)))}
                      className="min-w-0 flex-1 rounded-lg border border-border px-2 py-1.5 font-normal"
                    />
                  </label>
                ))}
              </div>
            </Section>
            <Section label="সঠিক উত্তর">
              <div className="flex gap-1.5">
                {ANSWER_LETTERS.map((l, i) => (
                  <Toggle key={l} on={answer === i} onClick={() => setAnswer(answer === i ? null : i)}>
                    {l}
                  </Toggle>
                ))}
              </div>
            </Section>
          </>
        )}
        {isCq && <CqEditor value={cq} onChange={setCq} />}

        <Section label="কঠিনতা">
          <DifficultyPicker value={difficulty} onChange={setDifficulty} />
        </Section>
        <Section label="ট্যাগ">
          <TagsPicker value={tags} onChange={setTags} />
        </Section>
        <div className="grid grid-cols-2 gap-3">
          <Input label="বোর্ড বা পরীক্ষার নাম" value={boardName} onChange={setBoardName} placeholder="যেমন: ঢাকা বোর্ড" />
          <Input label="সাল" value={boardYear} onChange={setBoardYear} placeholder="যেমন: ২০২৪" />
        </div>
        <Section label="ব্যাখ্যা বা সমাধান">
          <textarea value={explanation} onChange={(e) => setExplanation(e.target.value)} rows={2} className="w-full rounded-lg border border-border px-3 py-2 text-sm" />
        </Section>

        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} className="h-4 w-4" />
            সেভের পর আরেকটা যোগ করব
          </label>
          <button type="button" disabled={!!busy} onClick={submit} className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} {busy ?? "ব্যাংকে যোগ করো"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
