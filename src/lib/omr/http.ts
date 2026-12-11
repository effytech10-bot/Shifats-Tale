if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
import { NextResponse } from "next/server";

/** API version the app checks; bump on breaking changes to /api/omr/v1. */
export const OMR_API_VERSION = 1;

export function omrJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-OMR-API-Version": String(OMR_API_VERSION) },
  });
}

export function omrError(status: number, error: string, message: string) {
  return omrJson({ error, message }, status);
}

export const unauthorized = () =>
  omrError(401, "UNAUTHORIZED", "This phone is not paired or was removed on the site. Pair it again.");
