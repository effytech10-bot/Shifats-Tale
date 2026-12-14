"use client";
/** Builds shuffled question sets as A4 page images (200 dpi) on a canvas. */
import { OPTIONS, type Answer, type BankItem, type ExamConfig, type GeneratedSet, type Part } from "./types";
import { ROW_TOL, type Rect } from "./options";
import { SCAN_BOTTOM, SCAN_SIDE, SCAN_TOP, drawMarkers, drawRollBoxes, toPaperLayout, type ScanCapture } from "./scan";

export const PAGE_W = 1654; // A4 @ 200 dpi
export const PAGE_H = 2339;
const M = 70;
export const FONT = "QSBangla, 'Nirmala UI', 'Noto Sans Bengali', 'Hind Siliguri', sans-serif";

const BN = "০১২৩৪৫৬৭৮৯";
export const toBn = (n: number | string) => String(n).replace(/[0-9]/g, (d) => BN[Number(d)]);
export const setCodes = (cfg: ExamConfig) =>
  Array.from({ length: cfg.setCount }, (_, i) => (cfg.setLabels === "bn" ? ["ক", "খ", "গ", "ঘ", "ঙ", "চ", "ছ", "জ"][i] : toBn(i + 1)));

let fontReady: Promise<void> | null = null;
export function ensureFont(): Promise<void> {
  if (fontReady) return fontReady;
  fontReady = (async () => {
    try {
      const f = new FontFace("QSBangla", "url('/fonts/Li%20Alinur%20Banglaborno%20Unicode.ttf')");
      await f.load();
      document.fonts.add(f);
    } catch {
      /* system Bangla font is used instead */
    }
  })();
  return fontReady;
}

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffled<T>(arr: T[], seed: number): T[] {
  const r = mulberry32(seed);
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const imgCache = new Map<string, Promise<HTMLImageElement>>();
function loadImg(src: string): Promise<HTMLImageElement> {
  let p = imgCache.get(src);
  if (!p) {
    p = new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = src;
    });
    imgCache.set(src, p);
  }
  return p;
}


/** Bangla list of question numbers: ৭ / ৭ ও ৮ / ৭, ৮ ও ৯ */
export function numberList(nums: number[]): string {
  const b = nums.map((n) => toBn(n));
  if (b.length <= 1) return b.join("");
  return `${b.slice(0, -1).join(", ")} ও ${b[b.length - 1]}`;
}

export const DEFAULT_STIMULUS_TEXT = "নিচের তথ্যের আলোকে {q} নং প্রশ্নের উত্তর দাও:";

/**
 * Move the option texts of a question part: option perm[j] is shown at position j (markers ক খ গ ঘ keep
 * their reading order). Rows are laid out again, so a long option never runs over the next marker.
 */
async function shufflePart(part: Part, perm: number[]): Promise<{ part: Part; marks: Rect[] }> {
  const o = part.opts!;
  const im = await loadImg(part.src);
  const M4 = o.markers;
  const cyOf = (r: number[]) => (r[1] + r[3]) / 2;
  // rows / columns of the 4 positions (reading order)
  const rowOf: number[] = [];
  const colOf: number[] = [];
  let row = 0;
  let col = 0;
  M4.forEach((m, j) => {
    if (j > 0) {
      const h = m[3] - m[1];
      if (Math.abs(cyOf(m) - cyOf(M4[j - 1])) < ROW_TOL * h) col++;
      else {
        row++;
        col = 0;
      }
    }
    rowOf.push(row);
    colOf.push(col);
  });
  const nCols = Math.max(...colOf) + 1;
  const mw = Math.max(...M4.map((m) => m[2] - m[0]));
  const gap = Math.round(mw * 0.9);
  const off = (j: number) => o.slots[j][0] - M4[j][0]; // marker left -> text start
  const cw = (src: number) => o.content[src][2] - o.content[src][0];
  const colX: number[] = [];
  for (let k = 0; k < nCols; k++) {
    const at = [0, 1, 2, 3].filter((j) => colOf[j] === k);
    let x = Math.min(...at.map((j) => M4[j][0]));
    if (k > 0) {
      x = Math.max(...at.map((j) => M4[j][0]));
      for (const j of [0, 1, 2, 3].filter((jj) => colOf[jj] === k - 1)) x = Math.max(x, colX[k - 1] + off(j) + cw(perm[j]) + gap);
    }
    colX.push(Math.round(x));
  }
  // rows are stacked again from the top of the option block, each as tall as the options it now holds
  // (a tall fraction moved into a short row would otherwise run into the next row)
  const all = [0, 1, 2, 3];
  const blockTop = Math.min(...all.map((j) => Math.min(M4[j][1], o.content[j][1])));
  const blockBot = Math.max(...all.map((j) => Math.max(M4[j][3], o.content[j][3])));
  const mhs = M4.map((m) => m[3] - m[1]);
  const rowGap = Math.max(4, Math.round(0.25 * Math.max(...mhs)));
  const centers: number[] = [];
  let cur = blockTop;
  for (let r = 0; r <= row; r++) {
    const js = all.filter((j) => rowOf[j] === r);
    const above = Math.max(...js.map((j) => Math.max(mhs[j] / 2, cyOf(M4[perm[j]]) - o.content[perm[j]][1])));
    const below = Math.max(...js.map((j) => Math.max(mhs[j] / 2, o.content[perm[j]][3] - cyOf(M4[perm[j]]))));
    centers.push(Math.round(cur + above));
    cur = Math.round(cur + above + below + rowGap);
  }
  const newBot = cur - rowGap;
  const delta = newBot - blockBot;
  const place = perm.map((src, j) => {
    const cs = o.content[src];
    const cy = centers[rowOf[j]];
    return { cs, mx: colX[colOf[j]], my: Math.round(cy - mhs[j] / 2), x: colX[colOf[j]] + off(j) + (cs[0] - o.slots[src][0]), y: Math.round(cy - (cyOf(M4[src]) - cs[1])) };
  });
  const needW = Math.max(part.w, ...place.map((p) => Math.ceil(p.x + (p.cs[2] - p.cs[0]) + 4)));
  const needH = Math.max(1, part.h + delta);
  const c = document.createElement("canvas");
  c.width = needW;
  c.height = needH;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, needW, needH);
  // above the options: as it was; left of the markers inside the block: as it was; below: moved by the change in height
  ctx.drawImage(im, 0, 0, part.w, blockTop, 0, 0, part.w, blockTop);
  const left = Math.min(...M4.map((m) => m[0]));
  if (left > 0) ctx.drawImage(im, 0, blockTop, left, blockBot - blockTop, 0, blockTop, left, blockBot - blockTop);
  if (part.h > blockBot) ctx.drawImage(im, 0, blockBot, part.w, part.h - blockBot, 0, blockBot + delta, part.w, part.h - blockBot);
  M4.forEach((m, j) => ctx.drawImage(im, m[0], m[1], m[2] - m[0], m[3] - m[1], place[j].mx, place[j].my, m[2] - m[0], m[3] - m[1]));
  for (const p of place) {
    const [x0, y0, x1, y1] = p.cs;
    ctx.drawImage(im, x0, y0, x1 - x0, y1 - y0, p.x, p.y, x1 - x0, y1 - y0);
  }
  // marker j (label ক খ গ ঘ in reading order) now sits at place[j]
  const marks = M4.map((m, j) => [place[j].mx, place[j].my, place[j].mx + (m[2] - m[0]), place[j].my + (m[3] - m[1])] as Rect);
  return { part: { ...part, src: c.toDataURL("image/png"), w: needW, h: needH, opts: null }, marks };
}

interface Piece {
  part?: Part;
  text?: string; // our own stimulus instruction line
  number?: number; // printed number for a question's first part
  /** this part holds question `q`'s ক খ গ ঘ markers at these rects (part px) */
  marks?: { q: number; rects: Rect[] };
  /** a row of our own ক খ গ ঘ bubbles for question `own` (its markers were not found on the scan) */
  own?: number;
}

const MX = 46; // page side margin
const TOP0 = 34;

function wrapText(text: string, width: number, fontPx: number): string[] {
  const probe = document.createElement("canvas").getContext("2d")!;
  probe.font = `bold ${fontPx}px ${FONT}`;
  const lines: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/)) {
    const t = cur ? `${cur} ${w}` : w;
    if (probe.measureText(t).width > width && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Height of the header block, so the layout knows where questions start. */
const SCAN_ROW = 100; // scannable first row: roll boxes, title, set box

const INSTRUCTION_H = 44;
const hasInstruction = (cfg: ExamConfig) => !!cfg.instruction?.trim();

function headerBottom(cfg: ExamConfig, pageNo: number): number {
  if (pageNo > 1) return TOP0 + 34 + 12;
  const two = !!(cfg.institution && cfg.title);
  const extra = hasInstruction(cfg) ? INSTRUCTION_H : 0;
  if (cfg.scannable) return SCAN_TOP + SCAN_ROW + (two ? 40 : 0) + 48 + 14 + extra;
  return TOP0 + 54 + (two ? 40 : 0) + 48 + 14 + extra;
}

/** The instruction line under the black band (page 1), shrunk to fit one line. */
function drawInstruction(ctx: CanvasRenderingContext2D, cfg: ExamConfig, bandBottom: number) {
  if (!hasInstruction(cfg)) return;
  const text = cfg.instruction!.trim();
  const room = PAGE_W - 2 * MX;
  let fs = 24;
  ctx.font = `${fs}px ${FONT}`;
  while (fs > 16 && ctx.measureText(text).width > room) ctx.font = `${--fs}px ${FONT}`;
  ctx.fillStyle = "#222";
  ctx.textAlign = "left";
  ctx.fillText(text, MX, bandBottom + 32);
  ctx.fillStyle = "#111";
}

/** Header in the style of a printed coaching sheet: big title, then a black band with time, subject and marks. */
function newPage(cfg: ExamConfig, code: string, pageNo: number) {
  const c = document.createElement("canvas");
  c.width = PAGE_W;
  c.height = PAGE_H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.fillStyle = "#111";
  ctx.textBaseline = "alphabetic";
  let y = TOP0;
  let roll: Rect[] = [];
  if (pageNo === 1 && cfg.scannable) {
    drawMarkers(ctx);
    y = SCAN_TOP;
    const two = !!(cfg.institution && cfg.title);
    // left: roll boxes · right: set box · middle: the title, shrunk if it would run into either
    const rb = drawRollBoxes(ctx, SCAN_SIDE, y + 4, FONT);
    roll = rb.boxes;
    const setX = PAGE_W - SCAN_SIDE - 118;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#111";
    ctx.strokeRect(setX, y + 4, 118, 64);
    ctx.fillStyle = "#111";
    ctx.textAlign = "center";
    ctx.font = `22px ${FONT}`;
    ctx.fillText("সেট", setX + 36, y + 46);
    ctx.font = `bold 44px ${FONT}`;
    ctx.fillText(code, setX + 86, y + 52);
    const room = 2 * Math.min(PAGE_W / 2 - rb.right - 20, setX - 20 - PAGE_W / 2);
    let fs = 46;
    const name = cfg.institution || cfg.title || "পরীক্ষা";
    ctx.font = `bold ${fs}px ${FONT}`;
    while (fs > 24 && ctx.measureText(name).width > room) ctx.font = `bold ${--fs}px ${FONT}`;
    ctx.fillText(name, PAGE_W / 2, y + 50);
    y += SCAN_ROW;
    if (two) {
      ctx.font = `bold 30px ${FONT}`;
      ctx.fillText(cfg.title, PAGE_W / 2, y + 30);
      y += 40;
    }
    ctx.fillStyle = "#111";
    ctx.fillRect(MX, y, PAGE_W - 2 * MX, 48);
    ctx.fillStyle = "#fff";
    ctx.font = `bold 28px ${FONT}`;
    ctx.textAlign = "left";
    ctx.fillText(`সময়: ${cfg.duration || "-"}`, MX + 16, y + 34);
    ctx.textAlign = "center";
    ctx.fillText([`বিষয়: ${cfg.subject || "-"}`, cfg.className ? `শ্রেণি: ${cfg.className}` : ""].filter(Boolean).join("   "), PAGE_W / 2, y + 34);
    ctx.textAlign = "right";
    ctx.fillText(`পূর্ণমান: ${cfg.fullMarks || "-"}`, PAGE_W - MX - 16, y + 34);
    ctx.fillStyle = "#111";
    drawInstruction(ctx, cfg, y + 48);
  } else if (pageNo === 1) {
    const two = !!(cfg.institution && cfg.title);
    ctx.textAlign = "center";
    ctx.font = `bold 46px ${FONT}`;
    ctx.fillText(cfg.institution || cfg.title || "পরীক্ষা", PAGE_W / 2, y + 42);
    if (cfg.className) {
      ctx.textAlign = "left";
      ctx.font = `bold 26px ${FONT}`;
      ctx.fillText(`শ্রেণি: ${cfg.className}`, MX, y + 38);
    }
    // set code box (top right)
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#111";
    ctx.strokeRect(PAGE_W - MX - 118, y, 118, 52);
    ctx.textAlign = "center";
    ctx.font = `20px ${FONT}`;
    ctx.fillText("সেট", PAGE_W - MX - 82, y + 34);
    ctx.font = `bold 38px ${FONT}`;
    ctx.fillText(code, PAGE_W - MX - 34, y + 40);
    y += 54;
    if (two) {
      ctx.textAlign = "center";
      ctx.font = `bold 30px ${FONT}`;
      ctx.fillText(cfg.title, PAGE_W / 2, y + 30);
      y += 40;
    }
    // black band
    ctx.fillStyle = "#111";
    ctx.fillRect(MX, y, PAGE_W - 2 * MX, 48);
    ctx.fillStyle = "#fff";
    ctx.font = `bold 28px ${FONT}`;
    ctx.textAlign = "left";
    ctx.fillText(`সময়: ${cfg.duration || "-"}`, MX + 16, y + 34);
    ctx.textAlign = "center";
    ctx.fillText(`বিষয়: ${cfg.subject || "-"}`, PAGE_W / 2, y + 34);
    ctx.textAlign = "right";
    ctx.fillText(`পূর্ণমান: ${cfg.fullMarks || "-"}`, PAGE_W - MX - 16, y + 34);
    ctx.fillStyle = "#111";
    drawInstruction(ctx, cfg, y + 48);
  } else {
    ctx.textAlign = "left";
    ctx.font = `22px ${FONT}`;
    ctx.fillText(`${cfg.institution || cfg.title || "পরীক্ষা"} · সেট ${code}`, MX, y + 24);
    ctx.fillRect(MX, y + 32, PAGE_W - 2 * MX, 2);
  }
  return { c, ctx, roll };
}

function footer(ctx: CanvasRenderingContext2D, code: string, pageNo: number, total: number) {
  if (total < 2) return;
  ctx.fillStyle = "#555";
  ctx.textAlign = "center";
  ctx.font = `18px ${FONT}`;
  ctx.fillText(`সেট ${code} · পৃষ্ঠা ${toBn(pageNo)}/${toBn(total)}`, PAGE_W / 2, PAGE_H - 18);
}

/** Lay out one set. Returns page images and the printed answer key. */
export async function buildSet(items: BankItem[], cfg: ExamConfig, code: string, optionSeed: number | null = null): Promise<GeneratedSet> {
  await ensureFont();
  let cols: number = cfg.columns;
  const gap = 26;
  const colWOf = (n: number) => (PAGE_W - 2 * MX - (n - 1) * gap) / n;
  let colW = colWOf(cols);
  let lastTs = 1;
  const bottom = cfg.scannable ? SCAN_BOTTOM : PAGE_H - 44;
  const rnd = optionSeed != null ? mulberry32(optionSeed) : null;
  const pieces: Piece[][] = [];
  const answers: Answer[] = [];
  let qn = 0;
  for (const it of items) {
    const unit: Piece[] = [];
    if (it.kind === "group") {
      const nums = it.questions.map((_, i) => qn + 1 + i);
      unit.push({ text: (cfg.stimulusText || DEFAULT_STIMULUS_TEXT).replace("{q}", numberList(nums)) });
    }
    it.stimulus.forEach((p) => unit.push({ part: p }));
    for (const q of it.questions) {
      qn++;
      let parts = q.parts;
      let answer = q.answer;
      const oi = parts.findIndex((p) => p.opts);
      let marks: Rect[] | null = oi >= 0 ? parts[oi].opts!.markers.map((m) => [...m] as Rect) : null;
      if (rnd && cfg.shuffleOptions && oi >= 0) {
        // Fisher-Yates on [0..3]; perm[j] = original option shown at position j
        const perm = [0, 1, 2, 3];
        for (let i = 3; i > 0; i--) {
          const j = Math.floor(rnd() * (i + 1));
          [perm[i], perm[j]] = [perm[j], perm[i]];
        }
        parts = [...parts];
        const sh = await shufflePart(parts[oi], perm);
        parts[oi] = sh.part;
        marks = sh.marks;
        const a = OPTIONS.indexOf(q.answer as (typeof OPTIONS)[number]);
        answer = a >= 0 ? OPTIONS[perm.indexOf(a)] : "";
      }
      answers.push(answer);
      const qi = qn - 1;
      parts.forEach((p, i) =>
        unit.push({ part: p, number: i === 0 ? qn : undefined, marks: marks && i === oi ? { q: qi, rects: marks } : undefined }),
      );
      // a scannable paper needs bubbles for every question: our own row when the scan's were not found
      if (cfg.scannable && !marks) unit.push({ own: qi });
    }
    pieces.push(unit);
  }

  type Placed = { piece: Piece; x: number; y: number; w: number; h: number; numSize: number; numBase: number; lines?: string[]; fontPx?: number; bubble?: number };
  const probe = document.createElement("canvas").getContext("2d")!;
  const gutterOf = (ts: number) => {
    probe.font = `bold ${Math.round(27 * ts)}px ${FONT}`;
    return Math.ceil(probe.measureText(`${toBn(Math.max(qn, 10))}.`).width) + Math.round(8 * ts);
  };
  const plan = (size: number) => {
    // wide scans are shrunk to the column width, so the scanned text is smaller than `size` says;
    // our own numbers and instruction lines follow the size the scanned text actually gets
    const ks: number[] = [];
    for (const unit of pieces)
      for (const pc of unit) {
        const p = pc.part;
        if (!p) continue;
        const isQ = pc.number != null || p.numberW > 0;
        const nominal = (PAGE_W / p.pageWidth) * size;
        const eff = isQ ? p.w - p.numberW : p.w;
        const avail = colW - (isQ ? gutterOf(size) : 0);
        ks.push(eff * nominal > avail ? (avail / eff / nominal) * size : size);
      }
    ks.sort((a, b) => a - b);
    const ts = ks.length ? ks[Math.floor(ks.length * 0.75)] : size;
    lastTs = ts;
    // our numbers and instruction lines match the scanned text as it will be printed:
    // measured from the first-line height of the questions at this scale
    const lhs: number[] = [];
    for (const unit of pieces)
      for (const pc of unit) {
        const p = pc.part;
        if (!p || pc.number == null || !p.lineH) continue;
        const eff = p.w - p.numberW;
        const k = Math.min((PAGE_W / p.pageWidth) * ts, (colW - gutterOf(ts)) / Math.max(1, eff));
        lhs.push(p.lineH * k);
      }
    lhs.sort((a, b) => a - b);
    const textPx = lhs.length ? Math.max(14, Math.min(40, Math.round(lhs[Math.floor(lhs.length / 2)] * 0.8))) : Math.round(24 * ts);
    const numSize = Math.round(textPx * 1.1);
    const tsT = numSize / 27;
    const gutter = gutterOf(tsT);
    const pieceGap = Math.max(2, Math.round(3 * ts));
    const unitGap = Math.max(4, Math.round(10 * ts));
    const pages: Placed[][][] = [];
    let page = 0;
    let col = 0;
    let pageTop = 0;
    let y = 0;
    const start = (n: number) => {
      pages.push(Array.from({ length: cols }, () => []));
      pageTop = headerBottom(cfg, n);
      y = pageTop;
    };
    start(1);
    const measure = (pc: Piece) => {
      if (pc.own != null) return { k: 1, h: Math.round(textPx * 1.7), bubble: Math.round(textPx * 1.25) };
      if (pc.text != null) {
        const fontPx = textPx;
        const lines = wrapText(pc.text, colW, fontPx);
        return { k: 1, h: lines.length * Math.round(fontPx * 1.4) + Math.round(fontPx * 0.25), lines, fontPx };
      }
      const p = pc.part!;
      const isQ = pc.number != null || p.numberW > 0;
      const avail = colW - (isQ ? gutter : 0);
      // one scale for all (the size most pieces get), so text looks the same everywhere;
      // only pieces still too wide for the column shrink further
      let k = (PAGE_W / p.pageWidth) * ts;
      const eff = isQ ? p.w - p.numberW : p.w;
      if (eff * k > avail) k = avail / eff;
      return { k, h: p.h * k };
    };
    const advance = () => {
      col++;
      if (col >= cols) {
        col = 0;
        page++;
        start(page + 1);
      } else y = pageTop;
    };
    for (const unit of pieces) {
      const ms = unit.map(measure);
      const unitH = ms.reduce((t, m) => t + m.h + pieceGap, 0);
      if (y > pageTop && y + unitH > bottom && unitH <= bottom - pageTop) advance();
      unit.forEach((pc, i) => {
        const m = ms[i];
        if (y + m.h > bottom && y > pageTop) advance();
        const x0 = MX + col * (colW + gap);
        const p = pc.part;
        const isQ = !!p && (pc.number != null || p.numberW > 0);
        const left = pc.own != null ? x0 + gutter : isQ ? Math.max(x0, x0 + gutter - p!.numberW * m.k) : x0;
        pages[page][col].push({
          piece: pc,
          x: left,
          y,
          w: p ? p.w * m.k : colW,
          h: m.h,
          numSize,
          numBase: p ? y + (p.lineTop + p.lineH) * m.k - Math.min(p.lineH * m.k * 0.12, 6) : 0,
          lines: "lines" in m ? m.lines : undefined,
          fontPx: "fontPx" in m ? m.fontPx : undefined,
          bubble: "bubble" in m ? m.bubble : undefined,
        });
        y += m.h + pieceGap;
      });
      y += unitGap;
    }
    return pages;
  };

  let size = cfg.sizePct / 100;
  if (cfg.fitOnePage) {
    // the largest size that still fits on one page (questions get as big as the page allows)
    const fit = () => {
      let lo = 0.3;
      let hi = 2.5;
      if (plan(lo).length > 1) return lo;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (plan(mid).length === 1) lo = mid;
        else hi = mid;
      }
      return lo;
    };
    // wide scans (e.g. from a two-column sheet) read bigger in one column fewer: take whichever
    // column count gives the larger text
    let best = { n: cols, size: fit(), ts: 0 };
    plan(best.size);
    best.ts = lastTs;
    if (cols > 1) {
      cols = cfg.columns - 1;
      colW = colWOf(cols);
      const s2 = fit();
      const one = plan(s2).length === 1;
      if (one && lastTs > best.ts * 1.05) best = { n: cols, size: s2, ts: lastTs };
    }
    cols = best.n;
    colW = colWOf(cols);
    size = best.size;
  }
  const pagesPlaced = plan(size);
  const total = pagesPlaced.length;
  const urls: string[] = [];
  let scan: GeneratedSet["scan"] = null;
  for (let pi = 0; pi < total; pi++) {
    const { c, ctx, roll } = newPage(cfg, code, pi + 1);
    const cap: ScanCapture = { roll, questions: answers.map(() => null) };
    const top = headerBottom(cfg, pi + 1);
    // column rules
    ctx.fillStyle = "#999";
    for (let ci = 1; ci < cols; ci++) ctx.fillRect(MX + ci * (colW + gap) - gap / 2, top, 1.5, bottom - top);
    for (let ci = 0; ci < cols; ci++) {
      for (const p of pagesPlaced[pi][ci]) {
        if (p.piece.own != null) {
          // our own bubbles: ক খ গ ঘ in circles, in one row
          const d = p.bubble!;
          const cy = p.y + p.h / 2;
          const rects: Rect[] = [];
          OPTIONS.forEach((lab, j) => {
            const cx = p.x + d / 2 + j * d * 2.1;
            ctx.strokeStyle = "#111";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = "#111";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.font = `${Math.round(d * 0.6)}px ${FONT}`;
            ctx.fillText(lab, cx, cy + d * 0.04);
            ctx.textBaseline = "alphabetic";
            rects.push([cx - d / 2, cy - d / 2, cx + d / 2, cy + d / 2]);
          });
          cap.questions[p.piece.own] = { rects, own: true };
          continue;
        }
        if (p.lines) {
          ctx.fillStyle = "#111";
          ctx.textAlign = "left";
          ctx.font = `bold ${p.fontPx}px ${FONT}`;
          const lh = Math.round(p.fontPx! * 1.4);
          p.lines.forEach((l, i) => ctx.fillText(l, p.x, p.y + i * lh + p.fontPx! * 1.02));
          continue;
        }
        const im = await loadImg(p.piece.part!.src);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(im, p.x, p.y, p.w, p.h);
        const mk = p.piece.marks;
        if (mk) {
          const k = p.w / p.piece.part!.w;
          cap.questions[mk.q] = { rects: mk.rects.map(([a, b, c2, d2]) => [p.x + a * k, p.y + b * k, p.x + c2 * k, p.y + d2 * k] as Rect), own: false };
        }
        if (p.piece.number != null) {
          ctx.fillStyle = "#111";
          ctx.textAlign = "left";
          ctx.font = `bold ${p.numSize}px ${FONT}`;
          ctx.fillText(`${toBn(p.piece.number)}.`, MX + ci * (colW + gap), p.numBase);
        }
      }
    }
    footer(ctx, code, pi + 1, total);
    if (cfg.scannable && total === 1) scan = toPaperLayout(ctx, cap);
    urls.push(c.toDataURL("image/jpeg", 0.92));
  }
  return {
    code,
    pages: urls,
    answers,
    order: items.map((it) => ({ itemId: it.id, questionIds: it.questions.map((q) => q.id) })),
    scan,
    sizePct: Math.round(size * 100),
    columns: cols,
  };
}

/** Set number i (0-based) of a paper: the question order and option shuffle come from the seed. */
export function buildSetAt(items: BankItem[], cfg: ExamConfig, i: number): Promise<GeneratedSet> {
  const code = setCodes(cfg)[i];
  const original = i === 0 && cfg.firstSetOriginal;
  const order = original || cfg.shuffleQuestions === false ? items : shuffled(items, cfg.seed + i * 7919);
  return buildSet(order, cfg, code, original ? null : cfg.seed + i * 104729);
}

export async function buildAllSets(items: BankItem[], cfg: ExamConfig): Promise<GeneratedSet[]> {
  const codes = setCodes(cfg);
  const out: GeneratedSet[] = [];
  for (let i = 0; i < codes.length; i++) {
    out.push(await buildSetAt(items, cfg, i));
  }
  return out;
}

/** Answer-key sheet image for all sets (A4). */
export async function buildAnswerKeyPage(sets: GeneratedSet[], cfg: ExamConfig): Promise<string> {
  await ensureFont();
  const c = document.createElement("canvas");
  c.width = PAGE_W;
  c.height = PAGE_H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.fillStyle = "#111";
  ctx.textAlign = "center";
  ctx.font = `bold 38px ${FONT}`;
  ctx.fillText(`উত্তরমালা: ${cfg.title || "পরীক্ষা"}`, PAGE_W / 2, M + 40);
  ctx.font = `24px ${FONT}`;
  ctx.fillText([cfg.subject, cfg.className].filter(Boolean).join(" · "), PAGE_W / 2, M + 80);
  const n = Math.max(...sets.map((s) => s.answers.length));
  const cols = sets.length + 1;
  const tableW = Math.min(PAGE_W - 2 * M, 160 + sets.length * 170);
  const cw = tableW / cols;
  const x0 = (PAGE_W - tableW) / 2;
  const rowH = Math.min(46, (PAGE_H - 260) / (n + 1));
  let y = M + 120;
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillText("প্রশ্ন", x0 + cw / 2, y + rowH * 0.7);
  sets.forEach((s, i) => ctx.fillText(`সেট ${s.code}`, x0 + cw * (i + 1.5), y + rowH * 0.7));
  ctx.fillRect(x0, y + rowH, tableW, 2);
  y += rowH;
  ctx.font = `24px ${FONT}`;
  for (let r = 0; r < n; r++) {
    if (r % 2 === 0) {
      ctx.fillStyle = "#f2f2f2";
      ctx.fillRect(x0, y, tableW, rowH);
    }
    ctx.fillStyle = "#111";
    ctx.fillText(toBn(r + 1), x0 + cw / 2, y + rowH * 0.7);
    sets.forEach((s, i) => ctx.fillText(s.answers[r] || "—", x0 + cw * (i + 1.5), y + rowH * 0.7));
    y += rowH;
  }
  return c.toDataURL("image/png");
}
