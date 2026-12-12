import test from "node:test";
import assert from "node:assert";
import { resolveUploadContentType, servedContentType, INLINE_TYPES } from "../src/lib/files/allowed-uploads";

test("uploads: documents and images are accepted with their own type", () => {
  assert.strictEqual(resolveUploadContentType("notes.pdf", "application/pdf"), "application/pdf");
  assert.strictEqual(resolveUploadContentType("Slides.PPTX", ""), "application/vnd.openxmlformats-officedocument.presentationml.presentation");
  assert.strictEqual(resolveUploadContentType("sheet.docx", "application/octet-stream"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  assert.strictEqual(resolveUploadContentType("photo.jpg", "image/jpeg"), "image/jpeg");
});

test("uploads: web pages, SVG and mismatched types are refused", () => {
  assert.strictEqual(resolveUploadContentType("page.html", "text/html"), null);
  assert.strictEqual(resolveUploadContentType("logo.svg", "image/svg+xml"), null);
  assert.strictEqual(resolveUploadContentType("trick.pdf", "text/html"), null);
  assert.strictEqual(resolveUploadContentType("noextension", "application/pdf"), null);
});

test("serving: unknown stored types become a plain download", () => {
  assert.strictEqual(servedContentType("text/html", "old.html"), "application/octet-stream");
  assert.strictEqual(servedContentType("text/html", "old.pdf"), "application/pdf");
  assert.strictEqual(servedContentType("application/pdf", "a.pdf"), "application/pdf");
  assert.ok(!INLINE_TYPES.has("application/vnd.openxmlformats-officedocument.wordprocessingml.document"));
});
