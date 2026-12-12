if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
import { createAdminClient } from "./supabase/admin";
import { headers } from "next/headers";

export class RateLimitError extends Error {
  constructor(message = "Too many requests. Please try again later.") {
    super(message);
    this.name = "RateLimitError";
  }
}

/**
 * The caller's IP address, read only from headers the host itself sets.
 *
 * On Vercel, x-real-ip and the first x-forwarded-for entry are written by
 * Vercel's edge and can't be forged by the browser. cf-connecting-ip is only
 * trusted when TRUST_CF_CONNECTING_IP=true, i.e. when the site really sits
 * behind Cloudflare; otherwise anyone could send that header and get a fresh
 * limit on every request.
 */
export async function getClientIp(): Promise<string> {
  const reqHeaders = await headers();

  if (process.env.TRUST_CF_CONNECTING_IP === "true") {
    const cfIp = reqHeaders.get("cf-connecting-ip");
    if (cfIp) return cfIp.trim();
  }

  const realIp = reqHeaders.get("x-real-ip");
  if (realIp) return realIp.trim();

  const forwardedFor = reqHeaders.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0].trim();
  }
  return "127.0.0.1";
}

/** PostgREST answers PGRST202 when a database function doesn't exist (migration not applied yet). */
function isMissingFunction(error: { code?: string; message?: string } | null) {
  return !!error && (error.code === "PGRST202" || /could not find the function/i.test(error.message || ""));
}

/**
 * Counts one request against `key` and throws RateLimitError past `limit`
 * within `durationSeconds`.
 *
 * Uses the database's atomic consume_rate_limit function, so two requests at
 * the same moment can't both slip under the limit. If that function isn't in
 * the database yet, it falls back to the older read-then-write counter.
 * A database outage still lets the request through, as before, so students
 * aren't locked out of their materials.
 */
export async function rateLimit(key: string, limit: number, durationSeconds: number) {
  const admin = createAdminClient();

  try {
    const { data: allowed, error } = await (admin as any).rpc("consume_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_duration_seconds: durationSeconds,
    });

    if (!error) {
      // Expired rows are reset in place by the function; now and then clear
      // out old ones so the table doesn't keep every IP forever.
      if (Math.random() < 0.02) {
        await admin.from("rate_limits").delete().lt("expires_at", new Date().toISOString());
      }
      if (allowed === false) throw new RateLimitError();
      return;
    }

    if (!isMissingFunction(error)) {
      console.error("Rate limiter RPC failure:", error);
      return;
    }
  } catch (err) {
    if (err instanceof RateLimitError) throw err;
    console.error("Rate limiting execution error:", err);
    return;
  }

  await legacyRateLimit(admin, key, limit, durationSeconds);
}

async function legacyRateLimit(
  admin: ReturnType<typeof createAdminClient>,
  key: string,
  limit: number,
  durationSeconds: number
) {
  const now = new Date();
  try {
    // 1. Periodic cleanup of expired entries
    await admin
      .from("rate_limits")
      .delete()
      .lt("expires_at", now.toISOString());

    // 2. Query target key
    const { data: record, error: selectError } = await admin
      .from("rate_limits")
      .select("*")
      .eq("key", key)
      .maybeSingle();

    if (selectError) {
      console.error("Rate limiter fetch failure:", selectError);
      return; // Fail-open on DB connection issues to avoid locking out legitimate users
    }

    if (!record) {
      const expiresAt = new Date(now.getTime() + durationSeconds * 1000).toISOString();
      await admin.from("rate_limits").insert({
        key,
        hits: 1,
        expires_at: expiresAt,
      });
    } else {
      if (record.hits >= limit) {
        throw new RateLimitError();
      }
      await admin
        .from("rate_limits")
        .update({ hits: record.hits + 1 })
        .eq("key", key);
    }
  } catch (err) {
    if (err instanceof RateLimitError) throw err;
    console.error("Rate limiting execution error:", err);
  }
}
