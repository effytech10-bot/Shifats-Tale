"use client";
import { cropBox, newId, orderBoxes } from "./image";
import { detectWithTemplates, subGray, type GrayBuf } from "./options";
import type { BankItem, PageDoc, Part, QuestionEntry } from "./types";

export interface Draft {
  items: BankItem[];
  questionCount: number;
  warnings: string[];
}

/** Turn the edited boxes of all pages into question items (crops made here). */
export async function buildDraft(pages: PageDoc[], meta: { source: string; subject: string; chapter: string; className: string }): Promise<Draft> {
  const items: BankItem[] = [];
  const warnings: string[] = [];
  let pendingGroup: { item: BankItem; need: number } | null = null;
  let lastQuestion: QuestionEntry | null = null;
  let lastStimulus: Part[] | null = null;
  let qNo = 0;
  const now = Date.now();
  const grays = new Map<Part, GrayBuf>();
  const crop = (page: PageDoc, b: Parameters<typeof cropBox>[1], erase: boolean, opts: boolean): Part => {
    const { gray, ...part } = cropBox(page, b, erase, opts);
    if (gray) grays.set(part, gray);
    return part;
  };
  let n = 0;
  const mk = (kind: "single" | "group"): BankItem => ({
    id: newId("item"),
    kind,
    stimulus: [],
    questions: [],
    source: meta.source,
    subject: meta.subject,
    chapter: meta.chapter,
    className: meta.className,
    createdAt: now + items.length,
  });
  for (const page of pages) {
    for (const b of orderBoxes(page)) {
      if (++n % 4 === 0) await new Promise((r) => setTimeout(r, 0));
      if (b.type === "stimulus") {
        if (pendingGroup && pendingGroup.item.questions.length === 0) warnings.push("একটা উদ্দীপকের পরে কোনো প্রশ্ন নেই।");
        const item = mk("group");
        item.stimulus.push(crop(page, b, false, false));
        items.push(item);
        pendingGroup = { item, need: Math.max(1, b.groupSize || 2) };
        lastStimulus = item.stimulus;
        lastQuestion = null;
      } else if (b.type === "continuation") {
        if (lastQuestion) lastQuestion.parts.push(crop(page, b, false, true));
        else if (lastStimulus) lastStimulus.push(crop(page, b, false, false));
        else warnings.push("একটা \"আগের অংশ\" বক্সের আগে কোনো প্রশ্ন নেই, সেটা বাদ গেছে।");
      } else {
        qNo++;
        const q: QuestionEntry = { id: newId("q"), parts: [crop(page, b, true, true)], answer: "", sourceNo: qNo };
        if (pendingGroup && pendingGroup.item.questions.length < pendingGroup.need) {
          pendingGroup.item.questions.push(q);
          if (pendingGroup.item.questions.length >= pendingGroup.need) pendingGroup = null;
        } else {
          pendingGroup = null;
          const item = mk("single");
          item.questions.push(q);
          items.push(item);
        }
        lastQuestion = q;
        lastStimulus = null;
      }
    }
  }
  // second chance for questions whose ক খ গ ঘ were not found: match the markers found elsewhere on the sheet
  const allQ = items.flatMap((it) => it.questions);
  const tpl: GrayBuf[][] = [[], [], [], []];
  for (const q of allQ)
    for (const p of q.parts)
      if (p.opts && grays.has(p) && tpl[0].length < 6) p.opts.markers.forEach((m, i) => tpl[i].push(subGray(grays.get(p)!, m)));
  if (tpl.every((t) => t.length)) {
    const templates = tpl;
    for (const q of allQ) {
      if (q.parts.some((p) => p.opts)) continue;
      for (let i = q.parts.length - 1; i >= 0; i--) {
        const g = grays.get(q.parts[i]);
        if (!g) continue;
        await new Promise((r) => setTimeout(r, 0));
        const o = detectWithTemplates(g, templates);
        if (o) {
          q.parts[i].opts = o;
          break;
        }
      }
    }
  }
  const noOpts = allQ.filter((q) => !q.parts.some((p) => p.opts)).map((q) => q.sourceNo);
  if (noOpts.length) warnings.push(`${noOpts.map((v) => v.toLocaleString("bn-BD")).join(", ")} নং প্রশ্নের ক-খ-গ-ঘ খুঁজে পাওয়া যায়নি, এগুলোর অপশন এলোমেলো হবে না (প্রশ্নের জায়গা ঠিকই বদলাবে)।`);
  const empty = items.filter((it) => it.questions.length === 0);
  if (empty.length) warnings.push(`${empty.length}টা উদ্দীপকের সাথে কোনো প্রশ্ন জোড়া যায়নি, সেগুলো বাদ গেছে।`);
  return { items: items.filter((it) => it.questions.length > 0), questionCount: qNo, warnings };
}
