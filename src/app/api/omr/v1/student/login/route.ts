import { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit, getClientIp, RateLimitError } from "@/lib/rate-limit";
import { createAuditLog } from "@/lib/audit";
import { omrError, omrJson, OMR_API_VERSION } from "@/lib/omr/http";
import { parseStudentLogin, studentLoginSchema } from "@/lib/practice/self-exam";
import { findStudentAuthUserByCode, issueStudentToken, loadAppStudent } from "@/lib/practice/student-app";
import { isMissingTable } from "@/lib/practice/service";

export const dynamic = "force-dynamic";

/**
 * POST /api/omr/v1/student/login  { login, password, deviceName }   (older app builds: { email, ... })
 * A student signs in to the app's student mode with their site email or student ID, and their site
 * password. An ID is turned into the account's email here; the password is checked by Supabase and
 * not kept; the app gets a token, returned only here, once. A wrong ID and a wrong password get the
 * same answer.
 */
const WRONG_LOGIN = "ইমেইল/আইডি বা পাসওয়ার্ড ঠিক নেই।";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return omrError(400, "INVALID", "ইমেইল বা আইডি আর পাসওয়ার্ড দাও।");
  }
  const parsed = studentLoginSchema.safeParse(body);
  const id = parsed.success ? parseStudentLogin(parsed.data.login || parsed.data.email || "") : null;
  if (!parsed.success || !id) return omrError(400, "INVALID", "ইমেইল বা আইডি আর পাসওয়ার্ড ঠিকমতো লেখো।");
  const { password, deviceName } = parsed.data;
  const tooMany = () => omrError(429, "RATE_LIMITED", "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করো।");

  try {
    const ip = await getClientIp();
    await rateLimit(`student-app-login:${ip}`, 10, 10 * 60);
    if (id.kind === "email") await rateLimit(`student-app-login-email:${id.email}`, 10, 60 * 60);
    else await rateLimit(`student-app-login-id:${id.code.toLowerCase()}`, 10, 60 * 60);
  } catch (err) {
    if (err instanceof RateLimitError) return tooMany();
  }

  const admin = createAdminClient();
  let email: string;
  if (id.kind === "email") {
    email = id.email;
  } else {
    const authUserId = await findStudentAuthUserByCode(admin, id.code);
    if (!authUserId) return omrError(401, "WRONG_LOGIN", WRONG_LOGIN);
    const { data: found } = await admin.auth.admin.getUserById(authUserId);
    if (!found?.user?.email) return omrError(401, "WRONG_LOGIN", WRONG_LOGIN);
    email = found.user.email.toLowerCase();
    // the same account's tries count together, whether typed as an email or an ID
    try {
      await rateLimit(`student-app-login-email:${email}`, 10, 60 * 60);
    } catch (err) {
      if (err instanceof RateLimitError) return tooMany();
    }
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return omrError(500, "SERVER_ERROR", "সাইটের সেটিং ঠিক নেই।");
  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data, error } = await auth.auth.signInWithPassword({ email, password });
  if (error || !data.user) return omrError(401, "WRONG_LOGIN", WRONG_LOGIN);
  // the app never uses this browser-style session; end it right away (only this one)
  await auth.auth.signOut({ scope: "local" }).catch(() => {});

  const { data: profile } = await admin.from("profiles").select("id").eq("auth_user_id", data.user.id).maybeSingle();
  if (!profile) return omrError(403, "FORBIDDEN", "এই অ্যাকাউন্টের প্রোফাইল পাওয়া যায়নি।");
  const who = await loadAppStudent(admin, profile.id);
  if (!who.ok) return omrError(403, "FORBIDDEN", who.reason);

  let token: string;
  try {
    token = await issueStudentToken(admin, profile.id, deviceName);
  } catch (err: any) {
    if (isMissingTable(err)) return omrError(503, "NOT_READY", "সাইটে সেলফ পরীক্ষা এখনো চালু হয়নি। স্যারকে জানাও।");
    return omrError(500, "SERVER_ERROR", "লগইন করা যায়নি। আবার চেষ্টা করো।");
  }

  await createAuditLog({
    actorProfileId: profile.id,
    action: "STUDENT_APP_SIGNED_IN",
    entityType: "student_app_tokens",
    entityId: profile.id,
    newValue: { device: deviceName },
  });

  return omrJson({
    apiVersion: OMR_API_VERSION,
    token,
    student: { name: who.profile.name, code: who.student.code },
  });
}
