"use client";

import React, { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Save } from "lucide-react";
import toast from "react-hot-toast";
import { saveOmrConfigAction } from "@/app/actions/omr";
import { OMR_OPTION_LABELS } from "@/lib/omr/grading";
import { parseKeyText } from "@/lib/omr/key-text";

export interface RollOption {
  digits: number;
  collisions: Array<{ roll: string; students: Array<{ name: string; code: string }> }>;
  noRoll: Array<{ name: string; code: string }>;
}

interface Initial {
  questionCount: number;
  setCount: number;
  rollDigits: number;
  marksPerQuestion: number;
  negativeMarks: number;
  answerKeys: Array<Array<number | null>>;
  scanningOpen: boolean;
  sheetCode: string;
}

interface Props {
  examId: string;
  totalMarks: number;
  examStatus: string;
  hasScans: boolean;
  rollOptions: RollOption[];
  initial: Initial | null;
}

const SET_LABELS = ["ক", "খ", "গ", "ঘ"];

function resizeKeys(keys: Array<Array<number | null>>, sets: number, questions: number) {
  return Array.from({ length: sets }, (_, s) =>
    Array.from({ length: questions }, (_, q) => keys[s]?.[q] ?? null)
  );
}

export function OmrSetupForm({ examId, totalMarks, examStatus, hasScans, rollOptions, initial }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [questionCount, setQuestionCount] = useState(initial?.questionCount ?? Math.min(100, Math.max(1, Math.round(totalMarks))));
  const [setCount, setSetCount] = useState(initial?.setCount ?? 1);
  const [rollDigits, setRollDigits] = useState(initial?.rollDigits ?? 3);
  const [marksPerQuestion, setMarksPerQuestion] = useState(initial?.marksPerQuestion ?? 1);
  const [negativeMarks, setNegativeMarks] = useState(initial?.negativeMarks ?? 0);
  const [scanningOpen, setScanningOpen] = useState(initial?.scanningOpen ?? true);
  const [keys, setKeys] = useState(() => resizeKeys(initial?.answerKeys ?? [], initial?.setCount ?? 1, initial?.questionCount ?? questionCount));
  const [activeSet, setActiveSet] = useState(0);
  const [keyText, setKeyText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const sheetLocked = hasScans && !!initial;
  const sized = useMemo(() => resizeKeys(keys, setCount, questionCount), [keys, setCount, questionCount]);
  const option = rollOptions.find((o) => o.digits === rollDigits);
  const suggestion = rollOptions.find((o) => o.collisions.length === 0)?.digits ?? null;
  const fullMarks = Math.round(questionCount * marksPerQuestion * 100) / 100;
  const filled = sized[Math.min(activeSet, setCount - 1)]?.filter((k) => k !== null).length ?? 0;

  const setAnswer = (s: number, q: number, o: number) => {
    setKeys((prev) => {
      const next = resizeKeys(prev, setCount, questionCount);
      next[s][q] = next[s][q] === o ? null : o;
      return next;
    });
  };

  const applyKeyText = () => {
    const parsed = parseKeyText(keyText);
    if (parsed.length === 0) {
      toast.error("Type the answers as ক খ গ ঘ, a b c d or 1 2 3 4.");
      return;
    }
    setKeys((prev) => {
      const next = resizeKeys(prev, setCount, questionCount);
      for (let q = 0; q < questionCount && q < parsed.length; q++) next[activeSet][q] = parsed[q];
      return next;
    });
    if (parsed.length !== questionCount) {
      toast(`${parsed.length} answers typed for ${questionCount} questions.`);
    }
    setKeyText("");
  };

  const save = () => {
    setError(null);
    startTransition(async () => {
      const res = await saveOmrConfigAction(examId, {
        questionCount,
        setCount,
        rollDigits,
        marksPerQuestion,
        negativeMarks,
        answerKeys: sized,
        scanningOpen,
      });
      if (!res.success) {
        setError(res.message);
        toast.error(res.message);
        return;
      }
      const regraded = res.data?.regraded ?? 0;
      toast.success(regraded > 0 ? `Saved. ${regraded} results re-marked with the new key.` : "OMR settings saved.");
      router.refresh();
    });
  };

  return (
    <div className="space-y-6 rounded-2xl border border-border/40 bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold text-primary">Sheet and answer key</h2>
        {initial && (
          <span className="rounded-lg bg-bg-soft px-3 py-1 font-mono text-xs font-bold text-primary">
            Sheet code {initial.sheetCode}
          </span>
        )}
      </div>

      {sheetLocked && (
        <p className="rounded-xl bg-bg-soft p-3 text-xs text-muted">
          Scans have come in, so the question count, sets and roll digits are fixed. Answer keys and marks can still change;
          saved scans are re-marked when you save.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-sm font-semibold">
          <span>Questions</span>
          <input
            type="number"
            min={1}
            max={100}
            disabled={sheetLocked}
            value={questionCount}
            onChange={(e) => setQuestionCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
            className="w-full rounded-xl border border-border px-3 py-2"
          />
        </label>
        <label className="space-y-1 text-sm font-semibold">
          <span>Sets</span>
          <select
            disabled={sheetLocked}
            value={setCount}
            onChange={(e) => {
              setSetCount(Number(e.target.value));
              setActiveSet(0);
            }}
            className="w-full rounded-xl border border-border px-3 py-2"
          >
            <option value={1}>1 (no set code)</option>
            <option value={2}>2 (ক খ)</option>
            <option value={3}>3 (ক খ গ)</option>
            <option value={4}>4 (ক খ গ ঘ)</option>
          </select>
        </label>
        <label className="space-y-1 text-sm font-semibold">
          <span>Marks per question</span>
          <input
            type="number"
            min={0.25}
            step={0.25}
            value={marksPerQuestion}
            onChange={(e) => setMarksPerQuestion(Number(e.target.value) || 0)}
            className="w-full rounded-xl border border-border px-3 py-2"
          />
        </label>
        <label className="space-y-1 text-sm font-semibold">
          <span>Minus per wrong answer</span>
          <input
            type="number"
            min={0}
            step={0.25}
            value={negativeMarks}
            onChange={(e) => setNegativeMarks(Number(e.target.value) || 0)}
            className="w-full rounded-xl border border-border px-3 py-2"
          />
        </label>
      </div>
      <p className={`text-xs ${fullMarks > totalMarks ? "text-red-600 font-bold" : "text-muted"}`}>
        Full marks on the sheet: {fullMarks} (exam total {totalMarks}). Scores below 0 count as 0.
      </p>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Roll digits on the sheet</p>
        <p className="text-xs text-muted">
          The roll is the last digits of each student&apos;s code (ST27002 gives 002 with 3 digits). Only students of this
          batch are compared.
        </p>
        <div className="flex flex-wrap gap-2">
          {rollOptions.map((o) => (
            <button
              key={o.digits}
              type="button"
              disabled={sheetLocked}
              onClick={() => setRollDigits(o.digits)}
              className={`rounded-xl border px-4 py-2 text-sm font-bold ${
                rollDigits === o.digits ? "border-primary bg-primary text-white" : "border-border bg-white text-primary"
              } disabled:opacity-60`}
            >
              {o.digits} digits{" "}
              <span className="font-medium">
                {o.collisions.length === 0 ? "· no clashes" : `· ${o.collisions.length} clash${o.collisions.length > 1 ? "es" : ""}`}
              </span>
            </button>
          ))}
        </div>
        {option && option.collisions.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="flex items-center gap-1 font-bold">
              <AlertTriangle className="h-4 w-4" /> These students would share a roll, so their sheets can&apos;t be matched:
            </p>
            <ul className="mt-1 list-disc pl-5">
              {option.collisions.map((c) => (
                <li key={c.roll}>
                  {c.roll}: {c.students.map((s) => `${s.name} (${s.code})`).join(", ")}
                </li>
              ))}
            </ul>
            <p className="mt-1">
              {suggestion ? `Use ${suggestion} digits to avoid this.` : "Even 5 digits clash; change one of these student codes."}
            </p>
          </div>
        )}
        {option && option.noRoll.length > 0 && (
          <p className="text-xs text-amber-800">
            No digits in the code of: {option.noRoll.map((s) => `${s.name} (${s.code})`).join(", ")}. Their sheets can&apos;t be matched.
          </p>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold">Answer key</p>
          {setCount > 1 &&
            Array.from({ length: setCount }, (_, s) => (
              <button
                key={s}
                type="button"
                onClick={() => setActiveSet(s)}
                className={`rounded-lg px-3 py-1 text-sm font-bold ${
                  activeSet === s ? "bg-primary text-white" : "bg-bg-soft text-primary"
                }`}
              >
                Set {SET_LABELS[s]}
              </button>
            ))}
          <span className="text-xs text-muted">
            {filled}/{questionCount} answered. Click an answer again to leave that question out.
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            value={keyText}
            onChange={(e) => setKeyText(e.target.value)}
            placeholder="Quick entry: কখগঘ… or abcd… or 1234… (- to skip)"
            className="min-w-[260px] flex-1 rounded-xl border border-border px-3 py-2 text-sm"
          />
          <button type="button" onClick={applyKeyText} className="rounded-xl bg-bg-soft px-4 py-2 text-sm font-bold text-primary">
            Fill set {SET_LABELS[activeSet]}
          </button>
        </div>
        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: questionCount }, (_, q) => (
            <div key={q} className="flex items-center gap-1">
              <span className="w-8 text-right text-xs font-bold text-muted">{q + 1}</span>
              {OMR_OPTION_LABELS.map((label, o) => {
                const on = sized[activeSet]?.[q] === o;
                return (
                  <button
                    key={o}
                    type="button"
                    onClick={() => setAnswer(activeSet, q, o)}
                    className={`h-7 w-7 rounded-full border text-xs font-bold ${
                      on ? "border-primary bg-primary text-white" : "border-border text-muted hover:border-primary"
                    }`}
                    aria-label={`Question ${q + 1} option ${label}`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={scanningOpen} onChange={(e) => setScanningOpen(e.target.checked)} />
        Scanning open (phones can send scans for this exam)
      </label>

      {examStatus === "RESULT_PUBLISHED" && (
        <p className="text-xs text-amber-800">
          Results are published, so new scans are kept on hold until you withdraw the results.
        </p>
      )}
      {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

      <button
        type="button"
        onClick={save}
        disabled={pending}
        className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-white hover:bg-primary-dark disabled:opacity-60"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        Save OMR settings
      </button>
    </div>
  );
}
