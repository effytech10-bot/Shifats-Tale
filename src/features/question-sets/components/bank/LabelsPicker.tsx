"use client";
import React, { useState } from "react";
import { X } from "lucide-react";
import { DIFFICULTIES, DIFFICULTY_LABEL, SUGGESTED_TAGS, type Difficulty } from "@/lib/question-bank/model";

export function DifficultyPicker({ value, onChange, allowNone = true }: { value: Difficulty | null; onChange: (v: Difficulty | null) => void; allowNone?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {allowNone && (
        <Chip on={value === null} onClick={() => onChange(null)}>
          ঠিক করা নেই
        </Chip>
      )}
      {DIFFICULTIES.map((d) => (
        <Chip key={d} on={value === d} onClick={() => onChange(d)} tone={d}>
          {DIFFICULTY_LABEL[d]}
        </Chip>
      ))}
    </div>
  );
}

/** Tags as chips: tap a suggested one, or type your own and press Enter. */
export function TagsPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState("");
  const add = (t: string) => {
    const v = t.trim();
    if (!v || value.includes(v) || value.length >= 20) return;
    onChange([...value, v.slice(0, 40)]);
  };
  const remove = (t: string) => onChange(value.filter((x) => x !== t));
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
            {t}
            <button type="button" onClick={() => remove(t)} aria-label={`${t} বাদ দাও`}>
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {SUGGESTED_TAGS.filter((t) => !value.includes(t)).map((t) => (
          <button key={t} type="button" onClick={() => add(t)} className="rounded-full border border-dashed border-border px-2.5 py-1 text-xs font-semibold text-muted hover:border-primary hover:text-primary">
            + {t}
          </button>
        ))}
      </div>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add(text);
            setText("");
          }
        }}
        onBlur={() => {
          if (text.trim()) {
            add(text);
            setText("");
          }
        }}
        placeholder="নিজের ট্যাগ লিখে Enter চাপুন"
        className="w-full rounded-lg border border-border px-3 py-1.5 text-sm"
      />
    </div>
  );
}

const TONE: Record<Difficulty, string> = {
  EASY: "bg-emerald-600 text-white border-emerald-600",
  MEDIUM: "bg-amber-500 text-white border-amber-500",
  HARD: "bg-red-600 text-white border-red-600",
};

function Chip({ on, onClick, tone, children }: { on: boolean; onClick: () => void; tone?: Difficulty; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-full border px-3 py-1 text-xs font-bold transition ${on ? (tone ? TONE[tone] : "border-primary bg-primary text-white") : "border-border bg-white text-text hover:border-primary/60"}`}
    >
      {children}
    </button>
  );
}

export function DifficultyBadge({ value }: { value: Difficulty | null }) {
  if (!value) return null;
  const cls = value === "EASY" ? "bg-emerald-50 text-emerald-700" : value === "MEDIUM" ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-700";
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${cls}`}>{DIFFICULTY_LABEL[value]}</span>;
}
