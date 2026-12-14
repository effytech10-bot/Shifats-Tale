/**
 * Self exams: a practice set of kind SELF_EXAM. The PDF ends with an OMR answer sheet; a student fills
 * it, scans it with the app (or later taps answers on the site), and the site marks it at once.
 * Plain data, zod and marking only, shared by the API routes, the pages and the tests.
 */
import { z } from "zod";
import { sheetConfigForExam, type SheetConfig } from "@/lib/omr/sheet-layout";

/** One OMR sheet holds at most 100 questions. */
export const MAX_SELF_EXAM_QUESTIONS = 100;
/** The sheet keeps a 3-digit roll box so it matches the app's layout; self exams don't read it. */
export const SELF_EXAM_ROLL_DIGITS = 3;
/** Most times one student may submit when the teacher sets a limit. */
export const MAX_ATTEMPTS_LIMIT = 50;

/** How one answer is sent and stored: 0-3 = ক-ঘ. */
export const BLANK = -1;
export const MULTIPLE = -2;
/** In an answer key: the bank has no right answer for this question. */
export const NO_KEY = -1;

export const OPTION_BN = ["ক", "খ", "গ", "ঘ"];

export const PRACTICE_KINDS = ["READ", "SELF_EXAM"] as const;
export type PracticeKind = (typeof PRACTICE_KINDS)[number];

/** The sheet a self exam prints, as the app reads it. */
export function selfExamSheetConfig(s: {
  questionCount: number;
  title?: string;
  subject?: string;
  className?: string;
  institution?: string;
}): SheetConfig {
  return sheetConfigForExam({
    questionCount: s.questionCount,
    rollDigits: SELF_EXAM_ROLL_DIGITS,
    setCount: 0,
    institution: s.institution ?? "",
    examTitle: s.title ? `সেলফ পরীক্ষা: ${s.title}` : "সেলফ পরীক্ষা",
    subject: s.subject ?? "",
    className: s.className ?? "",
  });
}

/** The link the sheet's QR code holds. A phone camera opens the site page; the app reads the id. */
export function selfExamUrl(origin: string, id: string): string {
  return `${origin.replace(/\/+$/, "")}/student/self-exams/${id}`;
}

const URL_RE = /^https?:\/\/[^/\s]+\/student\/self-exams\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;
/** The self exam id in a QR link, or null when the text is something else. */
export function selfExamIdFromUrl(text: string): string | null {
  const m = URL_RE.exec(text.trim());
  return m ? m[1].toLowerCase() : null;
}

/** What the app sends for one scanned sheet. */
export const submitAttemptSchema = z.object({
  clientId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, "তথ্য ঠিক নেই।"),
  answers: z
    .array(z.number().int().min(MULTIPLE).max(3))
    .min(1)
    .max(MAX_SELF_EXAM_QUESTIONS),
});
export type SubmitAttemptInput = z.infer<typeof submitAttemptSchema>;

/** A student's sign-in on the app. */
export const studentLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
  deviceName: z.string().trim().max(80).default(""),
});

export type ItemStatus = "RIGHT" | "WRONG" | "BLANK" | "MULTIPLE" | "NO_KEY";
export interface GradedItem {
  given: number;
  correct: number;
  status: ItemStatus;
}
export interface Graded {
  items: GradedItem[];
  correct: number;
  wrong: number;
  blank: number;
  score: number;
  total: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Marks one sheet. A question with more than one bubble counts as wrong; a blank one gets nothing.
 * A question the bank has no answer for is left out of the total for everyone.
 */
export function gradeSelfExam(answers: number[], key: number[], marksPerQuestion: number, negativeMarks: number): Graded {
  if (answers.length !== key.length) throw new Error("answers and key differ in length");
  let correct = 0;
  let wrong = 0;
  let blank = 0;
  let keyed = 0;
  const items: GradedItem[] = answers.map((given, i) => {
    const right = key[i];
    if (right === NO_KEY || right == null) return { given, correct: NO_KEY, status: "NO_KEY" };
    keyed++;
    if (given === BLANK) {
      blank++;
      return { given, correct: right, status: "BLANK" };
    }
    if (given === MULTIPLE) {
      wrong++;
      return { given, correct: right, status: "MULTIPLE" };
    }
    if (given === right) {
      correct++;
      return { given, correct: right, status: "RIGHT" };
    }
    wrong++;
    return { given, correct: right, status: "WRONG" };
  });
  const total = round2(Math.max(keyed, 1) * marksPerQuestion);
  const score = round2(correct * marksPerQuestion - wrong * negativeMarks);
  return { items, correct, wrong, blank, score, total };
}

/** The bank's right answers in printed order; NO_KEY where a question is gone or has none. */
export function answerKey(questionIds: string[], rows: { id: string; answer: number | null }[]): number[] {
  const byId = new Map(rows.map((r) => [r.id, r.answer]));
  return questionIds.map((id) => {
    const a = byId.get(id);
    return typeof a === "number" && a >= 0 && a <= 3 ? a : NO_KEY;
  });
}

/** "১২.৫" */
export function bnNumber(n: number): string {
  const BN = "০১২৩৪৫৬৭৮৯";
  const s = Number.isInteger(n) ? String(n) : String(round2(n));
  return s.replace(/[0-9]/g, (d) => BN[Number(d)]);
}

export function answerLabel(v: number): string {
  if (v === BLANK) return "খালি";
  if (v === MULTIPLE) return "একাধিক";
  return OPTION_BN[v] ?? "?";
}
