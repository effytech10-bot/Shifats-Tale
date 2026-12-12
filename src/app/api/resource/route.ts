import { NextRequest, NextResponse } from "next/server";
import { generateR2DownloadUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import { requireTeacher } from "@/lib/auth-guards";
import { INLINE_TYPES, servedContentType } from "@/lib/files/allowed-uploads";

const MAX_KEY_LENGTH = 512;

/**
 * Only plain object keys are accepted: no absolute paths, no "..",
 * no control characters.
 */
function isValidKey(key: string) {
  return (
    key.length > 0 &&
    key.length <= MAX_KEY_LENGTH &&
    !key.startsWith("/") &&
    !key.split("/").includes("..") &&
    !/[\u0000-\u001f\u007f]/.test(key)
  );
}

/**
 * A file may be served without login only when a published CMS page or item
 * links to it (checked in the database by public.is_public_resource_key).
 * Every other file (batch materials, finance receipts, drafts) needs an
 * active teacher session. Students reach their batch materials through
 * /api/materials/[contentId]/access, which checks enrollment.
 */
async function canReadKey(key: string): Promise<"ok" | "unauthenticated" | "forbidden"> {
  const supabase = await createClient();

  const { data: isPublic, error } = await (supabase as any).rpc("is_public_resource_key", {
    p_key: key,
  });
  if (!error && isPublic === true) {
    return "ok";
  }
  if (error) {
    console.error("is_public_resource_key check failed:", error.message);
  }

  try {
    await requireTeacher();
    return "ok";
  } catch (err: any) {
    return err?.name === "UnauthorizedError" ? "unauthenticated" : "forbidden";
  }
}

/** Keeps a header-safe file name: no quotes, slashes or control characters. */
function safeFileName(name: string) {
  const cleaned = name.replace(/[^\p{L}\p{N}._\- ]/gu, "_").slice(0, 150).trim();
  return cleaned || "document";
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const key = searchParams.get("key");
  const isDownload =
    searchParams.get("download") === "true" ||
    searchParams.get("download") === "1" ||
    searchParams.get("mode") === "download";

  const noStore = { "Cache-Control": "private, no-store", Pragma: "no-cache" };

  if (!key || !isValidKey(key)) {
    return NextResponse.json({ error: "Missing or invalid key parameter" }, { status: 400, headers: noStore });
  }

  const access = await canReadKey(key);
  if (access === "unauthenticated") {
    return NextResponse.json({ error: "Login required" }, { status: 401, headers: noStore });
  }
  if (access === "forbidden") {
    return NextResponse.json({ error: "Access denied" }, { status: 403, headers: noStore });
  }

  try {
    const downloadUrl = await generateR2DownloadUrl(key);

    // Stream the file through this API to avoid cross-origin redirects & iframe blocks on mobile
    const fileRes = await fetch(downloadUrl);
    if (!fileRes.ok) {
      return NextResponse.json({ error: "File not found" }, { status: 404, headers: noStore });
    }

    const rawName = key.split("/").pop() || "document.pdf";
    const cleanedName = safeFileName(rawName.replace(/^\d+-/, ""));
    const isPdf = cleanedName.toLowerCase().endsWith(".pdf") || key.toLowerCase().endsWith(".pdf");
    const filename = isPdf && !cleanedName.toLowerCase().endsWith(".pdf") ? `${cleanedName}.pdf` : cleanedName;

    // Only known document and image types keep their type, and only PDFs and
    // images open inside the browser. Anything else is sent as a download, so
    // a stored HTML or SVG file can never run on this domain.
    const contentType = servedContentType(
      fileRes.headers.get("Content-Type") || (isPdf ? "application/pdf" : null),
      filename
    );
    const showInline = !isDownload && INLINE_TYPES.has(contentType);

    const resHeaders = new Headers(noStore);
    resHeaders.set("Content-Type", contentType);
    resHeaders.set("X-Content-Type-Options", "nosniff");
    resHeaders.set(
      "Content-Disposition",
      `${showInline ? "inline" : "attachment"}; filename="${filename}"`
    );

    return new NextResponse(fileRes.body as any, {
      status: 200,
      headers: resHeaders,
    });
  } catch (error) {
    console.error("Error resolving resource URL:", error);
    return NextResponse.json({ error: "Failed to load file" }, { status: 500, headers: noStore });
  }
}
