"use client";
/** Print and PDF export for generated A4 page images (JPEG data URLs). No extra dependency. */

function dataUrlBytes(url: string): Uint8Array {
  const b64 = url.slice(url.indexOf(",") + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function toJpeg(url: string): Promise<{ bytes: Uint8Array; w: number; h: number }> {
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = url;
  });
  let jpeg = url;
  if (!url.startsWith("data:image/jpeg")) {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    jpeg = c.toDataURL("image/jpeg", 0.92);
  }
  return { bytes: dataUrlBytes(jpeg), w: img.naturalWidth, h: img.naturalHeight };
}

/** A minimal PDF: one A4 page per image, the JPEG embedded as-is (DCTDecode). */
export async function pagesToPdf(urls: string[]): Promise<Blob> {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const push = (d: Uint8Array | string) => {
    const b = typeof d === "string" ? enc.encode(d) : d;
    chunks.push(b);
    pos += b.length;
  };
  const obj = (n: number, body: () => void) => {
    offsets[n] = pos;
    push(`${n} 0 obj\n`);
    body();
    push("\nendobj\n");
  };
  const A4W = 595.28;
  const A4H = 841.89;
  const imgs = [];
  for (const u of urls) imgs.push(await toJpeg(u));
  const n = imgs.length;
  // objects: 1 catalog, 2 pages, then per page: page, content, image
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  const kids = imgs.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`));
  imgs.forEach((im, i) => {
    const p = 3 + i * 3;
    obj(p, () =>
      push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4W} ${A4H}] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`),
    );
    const content = `q ${A4W} 0 0 ${A4H} 0 0 cm /Im0 Do Q`;
    obj(p + 1, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    obj(p + 2, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`);
      push(im.bytes);
      push("\nendstream");
    });
  });
  const total = 3 + n * 3;
  const xref = pos;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  push(x);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks as BlobPart[], { type: "application/pdf" });
}

/** The page images of a PDF written by pagesToPdf, in page order (each is a JPEG embedded as-is). */
export function pdfPageJpegs(bytes: Uint8Array): Uint8Array[] {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const out: Uint8Array[] = [];
  const re = /\/Subtype \/Image[^>]*\/Filter \/DCTDecode \/Length (\d+) >>\r?\nstream\r?\n/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const start = m.index + m[0].length;
    const len = Number(m[1]);
    if (start + len > bytes.length) break;
    out.push(bytes.slice(start, start + len));
  }
  return out;
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** Print A4 page images through a hidden iframe (one image per sheet, no browser margins). */
export function printPages(urls: string[]): Promise<void> {
  return new Promise((resolve) => {
    const f = document.createElement("iframe");
    f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(f);
    const doc = f.contentDocument!;
    doc.open();
    doc.write(
      `<!doctype html><html><head><meta charset="utf-8"><title>print</title><style>
      @page{size:A4;margin:0}html,body{margin:0;padding:0}
      img{display:block;width:210mm;height:297mm;page-break-after:always;break-after:page}
      img:last-child{page-break-after:auto;break-after:auto}
      </style></head><body>${urls.map((u) => `<img src="${u}">`).join("")}</body></html>`,
    );
    doc.close();
    const imgs = Array.from(doc.images);
    Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => ((i.onload = r), (i.onerror = r)))))).then(() => {
      const w = f.contentWindow!;
      const cleanup = () => {
        setTimeout(() => f.remove(), 500);
        resolve();
      };
      w.addEventListener("afterprint", cleanup, { once: true });
      w.focus();
      w.print();
      setTimeout(cleanup, 60000);
    });
  });
}
