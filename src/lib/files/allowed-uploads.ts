/**
 * File types teachers may upload to R2, and which of them the site may show
 * inline. Anything else (HTML, SVG, scripts) is refused at upload and, for
 * files already stored, only ever offered as a download.
 */
export const UPLOAD_TYPES: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "application/msword": [".doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.ms-powerpoint": [".ppt"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"],
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/webp": [".webp"],
};

/** Types that are safe to display inside the browser. */
export const INLINE_TYPES = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);

/** Largest upload accepted, matching the limit the materials form already shows. */
export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

function extensionOf(filename: string) {
  const dot = filename.lastIndexOf(".");
  return dot >= 0 ? filename.slice(dot).toLowerCase() : "";
}

/**
 * Picks the content type to sign the upload with. The browser's type is used
 * when it matches the file extension; a missing or generic browser type falls
 * back to the type the extension implies. Returns null for anything not allowed.
 */
export function resolveUploadContentType(filename: string, browserType: string | undefined | null): string | null {
  const ext = extensionOf(filename);
  if (!ext) return null;

  const type = (browserType || "").split(";")[0].trim().toLowerCase();
  if (type && UPLOAD_TYPES[type]?.includes(ext)) return type;

  if (!type || type === "application/octet-stream") {
    const match = Object.entries(UPLOAD_TYPES).find(([, exts]) => exts.includes(ext));
    return match ? match[0] : null;
  }

  return null;
}

/** Content type to send when serving a stored file: only known types pass through. */
export function servedContentType(storedType: string | null, filename: string) {
  const type = (storedType || "").split(";")[0].trim().toLowerCase();
  if (type && UPLOAD_TYPES[type]) return type;
  return resolveUploadContentType(filename, null) ?? "application/octet-stream";
}
