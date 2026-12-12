"use server";

import { requireTeacher } from "@/lib/auth-guards";
import { generateR2UploadUrl } from "@/lib/r2";
import { MAX_UPLOAD_BYTES, resolveUploadContentType } from "@/lib/files/allowed-uploads";

export async function getPreSignedUploadUrl(
  filename: string,
  contentType: string,
  fileSize?: number
) {
  try {
    // 1. Authorize: Only teachers/admins can upload materials
    await requireTeacher();

    // 2. Only documents and images are accepted. The type is signed into the
    //    upload URL, so the file can't be stored as HTML or a script.
    const signedType = resolveUploadContentType(String(filename || ""), contentType);
    if (!signedType) {
      return {
        success: false,
        error: "Only PDF, Word, PowerPoint, PNG, JPEG and WebP files can be uploaded.",
      };
    }
    if (typeof fileSize === "number" && fileSize > MAX_UPLOAD_BYTES) {
      return { success: false, error: "File is larger than 500 MB." };
    }

    // 3. Generate a unique key for the file to avoid collisions
    const timestamp = Date.now();
    const cleanFileName = filename.replace(/[^a-zA-Z0-9.\-_]/g, "");
    const uniqueKey = `materials/${timestamp}-${cleanFileName}`;

    // 4. Generate presigned URL
    const uploadUrl = await generateR2UploadUrl(uniqueKey, signedType);

    return {
      success: true,
      uploadUrl,
      r2Key: uniqueKey,
      contentType: signedType,
    };
  } catch (error: any) {
    console.error("Error generating presigned URL:", error);
    return {
      success: false,
      error: error.message || "Failed to generate upload URL",
    };
  }
}
