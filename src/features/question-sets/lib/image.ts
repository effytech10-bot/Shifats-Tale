"use client";
/**
 * Browser-side image helpers: load JPG/PNG/PDF pages, deskew, gray extraction,
 * run detection, and crop question images.
 */
import { detectQuestions, estimateSkew, resizeGray, type Gray } from "./detect";
import type { Box, PageDoc, Part } from "./types";
import { detectOptions, type GrayBuf } from "./options";

export const DETECT_WIDTH = 1500; // detection runs at this canonical width (tuned on real scans)

let uid = 0;
export const newId = (p = "id") => `${p}_${Date.now().toString(36)}_${(uid++).toString(36)}`;

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

async function fileToImageCanvas(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const c = canvasOf(img.naturalWidth, img.naturalHeight);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function pdfToCanvases(file: File): Promise<HTMLCanvasElement[]> {
  const pdfjs = await import("pdfjs-dist");
  // pdfjs-dist 3.x (the version this site uses); its worker is bundled from the package.
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.js", import.meta.url).toString();
  // isEvalSupported: false keeps a crafted PDF from running JavaScript (CVE-2024-4367 in pdfjs 3.x).
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
  const out: HTMLCanvasElement[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    // render at ~250 dpi for A4-ish pages (PDF units are 72 per inch)
    const scale = Math.min(4, 250 / 72, 3000 / base.width);
    const vp = page.getViewport({ scale });
    const c = canvasOf(Math.round(vp.width), Math.round(vp.height));
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas: c } as never).promise;
    out.push(c);
  }
  return out;
}

export async function loadFileAsCanvases(file: File): Promise<HTMLCanvasElement[]> {
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) return pdfToCanvases(file);
  return [await fileToImageCanvas(file)];
}

function grayOf(c: HTMLCanvasElement, w: number, h: number): Gray {
  const t = canvasOf(w, h);
  const ctx = t.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(c, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
  return { data: g, w, h };
}

function rotateCanvas(c: HTMLCanvasElement, deg: number): HTMLCanvasElement {
  if (!deg) return c;
  const out = canvasOf(c.width, c.height);
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(c, -c.width / 2, -c.height / 2);
  return out;
}

const yieldUI = () => new Promise((r) => setTimeout(r, 0));

/** Deskew a page and return it straightened. */
export async function straighten(c: HTMLCanvasElement): Promise<{ canvas: HTMLCanvasElement; skew: number }> {
  const s = Math.min(1, 900 / c.width);
  const g = grayOf(c, Math.round(c.width * s), Math.round(c.height * s));
  await yieldUI();
  const skew = estimateSkew(g);
  return { canvas: rotateCanvas(c, skew), skew };
}

/** Run detection on a (straightened) page canvas; boxes are returned in page pixel coordinates. */
export async function detectOnCanvas(c: HTMLCanvasElement, expected: number | null): Promise<{ boxes: Box[]; cols: [number, number][] }> {
  const s = DETECT_WIDTH / c.width; // detection is tuned at this width, so small scans are scaled up too
  const dw = Math.round(c.width * s);
  const dh = Math.round(c.height * s);
  const g: Gray = grayOf(c, dw, dh);
  await yieldUI();
  const res = detectQuestions(g, expected);
  const k = 1 / s;
  const pad = Math.round(4 * k);
  const cols = res.cols.map(([a, b]) => [Math.round(a * k), Math.round(b * k)] as [number, number]);
  const boxes: Box[] = res.blocks.map((b) => ({
    id: newId("box"),
    x: Math.max(0, Math.round(b.x0 * k) - pad),
    y: Math.max(0, Math.round(b.y0 * k) - pad),
    w: Math.min(c.width, Math.round((b.x1 - b.x0) * k) + 2 * pad),
    h: Math.min(c.height, Math.round((b.y1 - b.y0) * k) + 2 * pad),
    type: b.type,
    numx: b.numx != null ? Math.round(b.numx * k) + Math.round(1 * k) : null,
    groupSize: 2,
    col: b.col,
  }));
  for (const b of boxes) if (b.type === "stimulus") b.headY = autoHeadY({ canvas: c }, b);
  return { boxes, cols };
}

export function resizeGrayExport(g: Gray, w: number, h: number) {
  return resizeGray(g, w, h);
}

/** Order boxes column by column, top to bottom. Column of a box = the detected column containing its centre. */
export function orderBoxes(page: PageDoc): Box[] {
  const colOf = (b: Box) => {
    const cx = b.x + b.w / 2;
    if (!page.cols.length) return 0;
    let best = 0;
    let bd = Infinity;
    page.cols.forEach(([a, z], i) => {
      const d = cx < a ? a - cx : cx > z ? cx - z : 0;
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  };
  return [...page.boxes].map((b) => ({ ...b, col: colOf(b) })).sort((a, b) => a.col - b.col || a.y - b.y);
}

/** Text rows of a crop: runs of rows with ink, separated by blank gaps. */
function rowSegments(ctx: CanvasRenderingContext2D, w: number, h: number): [number, number][] {
  const d = ctx.getImageData(0, 0, w, h).data;
  return segmentsOf(d, w, h);
}

function segmentsOf(d: Uint8ClampedArray, w: number, h: number): [number, number][] {
  const prof = new Array<number>(h).fill(0);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = 0, i = y * w * 4; x < w; x++, i += 4) if (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 < 140) s++;
    prof[y] = s;
  }
  const thr = Math.max(1, Math.round(w * 0.002));
  const segs: [number, number][] = [];
  let st = -1;
  let gap = 0;
  for (let y = 0; y < h; y++) {
    if (prof[y] >= thr) {
      if (st < 0) st = y;
      gap = 0;
    } else if (st >= 0 && ++gap > 2) {
      segs.push([st, y - gap]);
      st = -1;
      gap = 0;
    }
  }
  if (st >= 0) segs.push([st, h - 1 - gap]);
  return segs;
}

/** Paper to pure white: light-gray watermarks, shadows and paper tint vanish; dark print stays. */
function cleanBackground(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 16) hist[(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0]++;
  // paper level = the 85th percentile of brightness
  let n = 0;
  const total = d.length / 16;
  let paper = 255;
  for (let v = 0; v < 256; v++) {
    n += hist[v];
    if (n >= total * 0.85) {
      paper = v;
      break;
    }
  }
  const cut = paper * 0.8;
  for (let i = 0; i < d.length; i += 4) {
    const l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    if (l >= cut) d[i] = d[i + 1] = d[i + 2] = 255;
    else {
      // stretch the remaining tones so text keeps its weight
      const k = Math.max(0, Math.min(1, l / cut));
      const v = Math.round(255 * k * k);
      d[i] = d[i + 1] = d[i + 2] = v;
    }
  }
  ctx.putImageData(im, 0, 0);
}

/** Right end of the text that starts at the left of rows [y0, y1] (stops at a wide blank gap, e.g. before a figure). */
function textEnd(ctx: CanvasRenderingContext2D, w: number, y0: number, y1: number): number {
  const h = Math.max(1, y1 - y0 + 1);
  const d = ctx.getImageData(0, y0, w, h).data;
  const colInk = new Uint8Array(w);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) if (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 < 140) colInk[p % w] = 1;
  let last = 0;
  let gap = 0;
  let started = false;
  for (let x = 0; x < w; x++) {
    if (colInk[x]) {
      last = x;
      started = true;
      gap = 0;
    } else if (started && ++gap > 2.5 * h) break;
  }
  return last;
}

/** Where a stimulus's instruction ends ("নিচের তথ্যের আলোকে ... নং প্রশ্নের উত্তর দাও:"): its first line, plus a short second line. */
export function autoHeadY(page: PageDoc | { canvas: HTMLCanvasElement }, b: Box): number | null {
  const c = canvasOf(Math.max(1, Math.round(b.w)), Math.max(1, Math.round(b.h)));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(page.canvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  cleanBackground(ctx, c.width, c.height);
  const minLine = page.canvas.width * 0.006;
  // lines are read on a strip at the left, so a figure beside the text does not merge with it
  const sw = Math.max(1, Math.round(c.width * 0.22));
  let segs = segmentsOf(ctx.getImageData(0, 0, sw, c.height).data, sw, c.height).filter((sg) => sg[1] - sg[0] >= minLine);
  // a sliver of the line above, cut by the box edge, is not the instruction
  if (segs.length > 2 && segs[0][0] <= 3) {
    const hs = segs.map((sg) => sg[1] - sg[0]).sort((x, y) => x - y);
    if (segs[0][1] - segs[0][0] < 0.6 * hs[Math.floor(hs.length / 2)]) segs = segs.slice(1);
  }
  if (!segs.length) return null;
  if (segs.length === 1) {
    // only the instruction is at the left (a figure sits in the middle below it)
    const full = rowSegments(ctx, c.width, c.height).filter((sg) => sg[0] > segs[0][1]);
    if (!full.length) return null;
    return Math.round(b.y + Math.min((segs[0][1] + full[0][0]) / 2, segs[0][1] + (segs[0][1] - segs[0][0]) * 0.5));
  }
  let end = 0;
  const h0 = segs[0][1] - segs[0][0];
  if (textEnd(ctx, c.width, segs[0][0], segs[0][1]) > c.width * 0.6 && segs.length > 2) {
    // a long first line: the instruction usually wraps onto a short second line ("উত্তর দাও:")
    const s1 = segs[1];
    if (s1[1] - s1[0] < 1.7 * h0 && textEnd(ctx, c.width, s1[0], s1[1]) < c.width * 0.6) end = 1;
  }
  const next = segs[end + 1];
  return Math.round(b.y + Math.min((segs[end][1] + next[0]) / 2, segs[end][1] + h0 * 0.5));
}

/** Grayscale copy of a canvas, for option detection. */
/** Scale a gray crop so its paper is white (255): print keeps its tone, however faint. */
function paperToWhite(g: GrayBuf): GrayBuf {
  const hist = new Uint32Array(256);
  for (let i = 0; i < g.data.length; i++) hist[g.data[i]]++;
  let n = 0;
  let paper = 255;
  for (let v = 0; v < 256; v++) {
    n += hist[v];
    if (n >= g.data.length * 0.85) {
      paper = v;
      break;
    }
  }
  const k = 255 / Math.max(1, paper);
  const d = new Uint8Array(g.data.length);
  for (let i = 0; i < d.length; i++) d[i] = Math.min(255, Math.round(g.data[i] * k));
  return { data: d, w: g.w, h: g.h };
}

function grayBuf(ctx: CanvasRenderingContext2D, w: number, h: number): GrayBuf {
  const d = ctx.getImageData(0, 0, w, h).data;
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
  return { data: g, w, h };
}

/** Crop a box from a page. For a question's first part, the printed number is whited out. */
export function cropBox(page: PageDoc, box: Box, eraseNumber: boolean, findOptions = false): Part & { gray?: GrayBuf } {
  const src = page.canvas;
  // a stimulus loses its instruction line; the set prints a new one with the new question numbers
  const b = box.type === "stimulus" && box.headY != null && box.headY > box.y + 4 && box.headY < box.y + box.h - 4 ? { ...box, y: box.headY, h: box.y + box.h - box.headY } : box;
  let c = canvasOf(Math.max(1, Math.round(b.w)), Math.max(1, Math.round(b.h)));
  let ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  // the crop as printed, before the paper is whitened: a faint option ring can lose its thin sides
  // to the whitening, so the ring search gets a second look at this copy. It follows every cut below.
  let raw: HTMLCanvasElement | null = null;
  let rawCtx: CanvasRenderingContext2D | null = null;
  if (findOptions) {
    raw = canvasOf(c.width, c.height);
    rawCtx = raw.getContext("2d", { willReadFrequently: true })!;
    rawCtx.drawImage(c, 0, 0);
    rawCtx.fillStyle = "#fff";
  }
  cleanBackground(ctx, c.width, c.height);
  let numberW = 0;
  let line = { top: 0, height: 0 };
  const minLine = page.canvas.width * 0.009; // a real text line is at least this tall
  if (eraseNumber) {
    const nx = b.numx != null ? b.numx - b.x : Math.round(page.canvas.width * 0.025);
    numberW = Math.max(0, Math.min(c.width * 0.3, nx + 2));
    // the number gutter: whiten its full height (old number, stray marks, rules); text lines are indented past it
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, numberW, c.height);
    rawCtx?.fillRect(0, 0, numberW, c.height);
  }
  let segs = rowSegments(ctx, c.width, c.height);
  // slivers of the neighbouring line cut by the box edge are whited out
  const edge = Math.max(3, Math.round(page.canvas.width * 0.002));
  const wipe = (sg: [number, number]) => {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, Math.max(0, sg[0] - 1), c.width, sg[1] - sg[0] + 3);
    rawCtx?.fillRect(0, Math.max(0, sg[0] - 1), c.width, sg[1] - sg[0] + 3);
  };
  if (segs.length > 1 && segs[0][0] <= edge && segs[0][1] - segs[0][0] < minLine) {
    wipe(segs[0]);
    segs = segs.slice(1);
  }
  const last = segs[segs.length - 1];
  if (segs.length > 1 && last[1] >= c.height - 1 - edge && last[1] - last[0] < minLine) {
    wipe(last);
    segs = segs.slice(0, -1);
  }
  // compact: big blank gaps between lines shrink, blank space above/below and at the right is cut off
  if (segs.length) {
    const hs0 = segs.map((sg) => sg[1] - sg[0] + 1).filter((v) => v >= minLine).sort((x, y) => x - y);
    const typ0 = hs0.length ? hs0[Math.floor(hs0.length / 2)] : minLine * 2;
    const maxGap = Math.max(4, Math.round(typ0 * 0.45));
    const pad = 3;
    const bands: [number, number, number][] = []; // [srcY0, srcY1, dstY0]
    let yy = pad;
    segs.forEach((sg, i) => {
      const y0 = i === 0 ? Math.max(0, sg[0] - pad) : sg[0];
      const y1 = Math.min(c.height - 1, sg[1] + (i === segs.length - 1 ? pad : 0));
      if (i > 0) yy += Math.min(maxGap, sg[0] - segs[i - 1][1] - 1);
      bands.push([y0, y1, i === 0 ? 0 : yy]);
      yy = (i === 0 ? 0 : yy) + (y1 - y0 + 1);
    });
    const newH = Math.max(1, yy);
    // right edge of the ink
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let maxX = 0;
    for (let i = 0, p = 0; i < d.length; i += 4, p++) if (d[i] < 140 && p % c.width > maxX) maxX = p % c.width;
    const newW = Math.max(numberW + 10, Math.min(c.width, maxX + 8));
    if (newH < c.height - 2 || newW < c.width - 2) {
      const c2 = canvasOf(newW, newH);
      const x2 = c2.getContext("2d", { willReadFrequently: true })!;
      x2.fillStyle = "#fff";
      x2.fillRect(0, 0, newW, newH);
      const map = (y: number) => {
        for (const [a, z, t] of bands) if (y >= a && y <= z) return t + (y - a);
        return null;
      };
      for (const [a, z, t] of bands) x2.drawImage(c, 0, a, newW, z - a + 1, 0, t, newW, z - a + 1);
      if (raw) {
        const r2 = canvasOf(newW, newH);
        const rx2 = r2.getContext("2d", { willReadFrequently: true })!;
        rx2.fillStyle = "#fff";
        rx2.fillRect(0, 0, newW, newH);
        for (const [a, z, t] of bands) rx2.drawImage(raw, 0, a, newW, z - a + 1, 0, t, newW, z - a + 1);
        raw = r2;
        rawCtx = rx2;
      }
      segs = segs.map((sg) => [map(Math.max(sg[0], bands[0][0])) ?? 0, map(sg[1]) ?? newH - 1] as [number, number]);
      c = c2;
      ctx = x2;
    }
  }
  if (eraseNumber) {
    const first = segs.find((sg) => sg[1] - sg[0] >= minLine) || segs[0] || [0, Math.round(c.height * 0.2)];
    // include the tops of tall letters above the matra
    const t0 = Math.max(0, first[0] - Math.round((first[1] - first[0]) * 0.15));
    line = { top: t0, height: first[1] - t0 + 1 };
    // a first line with a fraction is tall: the number goes at its middle, at normal line height
    const hs = segs.map((sg) => sg[1] - sg[0] + 1).filter((v) => v >= minLine).sort((x, y) => x - y);
    const pw = page.canvas.width;
    // typical line height; merged lines (tight scans) can make the median too big, so keep it to a sane range
    const typ = Math.min(pw * 0.02, Math.max(pw * 0.012, hs.length ? hs[Math.floor(hs.length / 2)] * 1.15 : line.height));
    if (line.height > typ * 1.6) {
      // the number goes on the densest text band of the tall line: its middle for a fraction,
      // the real text when marks of the line above touch it
      const h = Math.round(typ);
      const d = ctx.getImageData(0, line.top, c.width, line.height).data;
      const rows = new Array(line.height).fill(0);
      for (let i = 0, p = 0; i < d.length; i += 4, p++) if (d[i] < 140) rows[Math.floor(p / c.width)]++;
      let sum = 0;
      for (let y = 0; y < h; y++) sum += rows[y];
      let best = sum;
      let at = 0;
      for (let y = h; y < rows.length; y++) {
        sum += rows[y] - rows[y - h];
        if (sum > best) {
          best = sum;
          at = y - h + 1;
        }
      }
      line = { top: line.top + at, height: h };
    }
  }
  let opts = null;
  let gray: GrayBuf | undefined;
  if (findOptions) {
    gray = grayBuf(ctx, c.width, c.height);
    opts = detectOptions(gray, page.canvas.width);
    if (!opts && rawCtx) {
      const g2 = paperToWhite(grayBuf(rawCtx, c.width, c.height));
      opts = detectOptions(g2, page.canvas.width);
      if (opts) gray = g2;
    }
  }
  return {
    gray,
    opts,
    src: c.toDataURL("image/png"),
    w: c.width,
    h: c.height,
    pageWidth: page.canvas.width,
    numberW,
    lineTop: line.top,
    lineH: line.height,
  };
}
