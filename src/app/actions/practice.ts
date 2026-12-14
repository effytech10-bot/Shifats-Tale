"use server";
// Practice PDFs, teacher side: the browser makes the PDF from bank questions, uploads it straight to
// R2 with a one-hour link made here, then asks to send it to batches. Every call re-checks the teacher.

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireTeacher } from "@/lib/auth-guards";
import { createAuditLog } from "@/lib/audit";
import { deleteR2File, generateR2DownloadUrl, generateR2UploadUrl, r2ObjectSize } from "@/lib/r2";
import {
  isPracticeKeyFor,
  practiceFileName,
  practiceKey,
  sendPracticeSchema,
  uuid,
  type PracticeSetRow,
  type SendPracticeInput,
} from "@/lib/practice/model";
import { PracticeNotReady, isMissingTable, listPracticeSetsForTeacher } from "@/lib/practice/service";

type ActionResult<T = unknown> = { success: true; data: T } | { success: false; message: string };

const fail = (message: string): ActionResult<never> => ({ success: false, message });
function errorMessage(err: unknown) {
  if (err instanceof PracticeNotReady) return err.message;
  if (err instanceof Error && (err.name === "UnauthorizedError" || err.name === "ForbiddenError")) return "শুধু শিক্ষকরা প্র্যাকটিস PDF পাঠাতে পারেন।";
  console.error("practice:", err);
  return "কাজটা করা যায়নি। আবার চেষ্টা করুন।";
}

function refresh() {
  revalidatePath("/teacher/question-sets");
  revalidatePath("/student/practice");
}

export interface PracticeBatch {
  id: string;
  name: string;
  status: string;
  students: number;
}

/** Batches a practice PDF can go to (not finished or cancelled), with their active student counts. */
export async function listPracticeBatchesAction(): Promise<ActionResult<{ batches: PracticeBatch[] }>> {
  try {
    await requireTeacher();
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("batches")
      .select("id, name, code, status")
      .in("status", ["DRAFT", "OPEN", "RUNNING"])
      .order("name", { ascending: true });
    if (error) return fail(`ব্যাচের তালিকা আনা যায়নি: ${error.message}`);
    const ids = (data ?? []).map((b: any) => b.id);
    const { data: enrolls } = ids.length
      ? await admin.from("enrollments").select("batch_id").in("batch_id", ids).eq("status", "ACTIVE")
      : { data: [] };
    const count = new Map<string, number>();
    (enrolls ?? []).forEach((e: any) => count.set(e.batch_id, (count.get(e.batch_id) ?? 0) + 1));
    return {
      success: true,
      data: {
        batches: (data ?? []).map((b: any) => ({
          id: b.id,
          name: `${b.name}${b.code ? ` (${b.code})` : ""}`,
          status: b.status,
          students: count.get(b.id) ?? 0,
        })),
      },
    };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** A new practice id and a one-hour link to upload its PDF to. Nothing is saved until it is sent. */
export async function preparePracticeUploadAction(): Promise<ActionResult<{ id: string; key: string; url: string }>> {
  try {
    await requireTeacher();
    const id = randomUUID();
    const key = practiceKey(id, Date.now());
    const url = await generateR2UploadUrl(key, "application/pdf");
    return { success: true, data: { id, key, url } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Removes an uploaded PDF that was never sent (the teacher cancelled, or sending failed). */
export async function discardPracticeUploadAction(id: string, key: string): Promise<ActionResult<null>> {
  try {
    await requireTeacher();
    if (!uuid.safeParse(id).success || !isPracticeKeyFor(id, key)) return fail("তথ্য ঠিক নেই।");
    const admin = createAdminClient();
    const { data: existing } = await admin.from("practice_sets").select("id").eq("id", id).maybeSingle();
    if (existing) return fail("এই PDF আগেই পাঠানো হয়েছে।");
    await deleteR2File(key);
    return { success: true, data: null };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Saves an uploaded practice PDF, sends it to the chosen batches and tells their students. */
export async function sendPracticeSetAction(input: SendPracticeInput): Promise<ActionResult<{ id: string; notified: number }>> {
  try {
    const { profile } = await requireTeacher();
    const parsed = sendPracticeSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "তথ্য ঠিক নেই।");
    const v = parsed.data;
    const admin = createAdminClient();

    const size = await r2ObjectSize(v.key);
    if (size === null) return fail("PDF টা আপলোড হয়নি। আবার চেষ্টা করুন।");

    const { data: batches, error: batchError } = await admin.from("batches").select("id, name").in("id", v.batchIds);
    if (batchError) return fail(`ব্যাচ মেলানো যায়নি: ${batchError.message}`);
    if ((batches ?? []).length !== v.batchIds.length) return fail("একটা ব্যাচ আর পাওয়া যাচ্ছে না। তালিকা নতুন করে খুলুন।");

    const opensAt = v.opensAt ? new Date(v.opensAt).toISOString() : new Date().toISOString();
    const { error } = await admin.from("practice_sets").insert({
      id: v.id,
      kind: "READ",
      title: v.title,
      sender_name: v.senderName || null,
      note: v.note || null,
      subject: v.subject || null,
      class_name: v.className || null,
      chapters: v.chapters || null,
      question_ids: v.questionIds,
      question_count: v.questionIds.length,
      answer_place: v.answerPlace,
      columns: v.columns,
      page_count: v.pageCount,
      pdf_key: v.key,
      pdf_bytes: size || v.pdfBytes,
      opens_at: opensAt,
      closes_at: v.closesAt ? new Date(v.closesAt).toISOString() : null,
      created_by: profile.id,
    });
    if (isMissingTable(error)) throw new PracticeNotReady();
    if (error?.code === "23505") return fail("এই PDF আগেই পাঠানো হয়েছে।");
    if (error) return fail(`সেভ করা যায়নি: ${error.message}`);

    const { error: linkError } = await admin
      .from("practice_set_batches")
      .insert(v.batchIds.map((batchId) => ({ practice_set_id: v.id, batch_id: batchId })));
    if (linkError) {
      await admin.from("practice_sets").delete().eq("id", v.id);
      return fail(`ব্যাচে পাঠানো যায়নি: ${linkError.message}`);
    }

    // Tell every active student of those batches once, unless it opens later (they'll see it in the list then).
    let notified = 0;
    if (v.notify && Date.parse(opensAt) <= Date.now() + 60_000) {
      const { data: enrolls } = await admin
        .from("enrollments")
        .select("student:student_profiles ( profile_id )")
        .in("batch_id", v.batchIds)
        .eq("status", "ACTIVE");
      const profileIds = Array.from(
        new Set((enrolls ?? []).map((e: any) => (Array.isArray(e.student) ? e.student[0] : e.student)?.profile_id).filter(Boolean))
      ) as string[];
      const who = v.senderName ? `${v.senderName} ` : "";
      const count = v.questionIds.length.toLocaleString("bn-BD");
      const rows = profileIds.map((pid) => ({
        user_id: pid,
        type: "PRACTICE",
        title: `নতুন প্র্যাকটিস PDF: ${v.title}`,
        message: `${who}${count}টা প্রশ্নের একটা প্র্যাকটিস PDF দিয়েছেন${v.chapters ? `: ${v.chapters}` : ""}।`,
        related_entity_type: "practice_sets",
        related_entity_id: v.id,
      }));
      for (let i = 0; i < rows.length; i += 500) {
        const { error: nErr } = await admin.from("notifications").insert(rows.slice(i, i + 500));
        if (nErr) console.error("practice notifications:", nErr);
        else notified += Math.min(500, rows.length - i);
      }
    }

    await createAuditLog({
      actorProfileId: profile.id,
      action: "PRACTICE_SET_SENT",
      entityType: "practice_sets",
      entityId: v.id,
      newValue: { title: v.title, questions: v.questionIds.length, batches: v.batchIds, pages: v.pageCount, bytes: size },
    });
    refresh();
    return { success: true, data: { id: v.id, notified } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Every practice PDF sent, newest first, with how many students downloaded it. */
export async function listPracticeSetsAction(): Promise<ActionResult<{ sets: PracticeSetRow[] }>> {
  try {
    await requireTeacher();
    return { success: true, data: { sets: await listPracticeSetsForTeacher(createAdminClient()) } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** A short-lived link to open a sent practice PDF (for the teacher to check it). */
export async function practicePdfUrlAction(id: string): Promise<ActionResult<{ url: string }>> {
  try {
    await requireTeacher();
    if (!uuid.safeParse(id).success) return fail("তথ্য ঠিক নেই।");
    const { data } = await createAdminClient().from("practice_sets").select("pdf_key, title").eq("id", id).maybeSingle();
    if (!data) return fail("PDF টা আর নেই।");
    const url = await generateR2DownloadUrl(data.pdf_key, { downloadName: practiceFileName(data.title, id), inline: true, expiresIn: 600 });
    return { success: true, data: { url } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Stops sending a practice PDF: it leaves the students' list and its file is deleted. */
export async function deletePracticeSetAction(id: string): Promise<ActionResult<null>> {
  try {
    const { profile } = await requireTeacher();
    if (!uuid.safeParse(id).success) return fail("তথ্য ঠিক নেই।");
    const admin = createAdminClient();
    const { data } = await admin.from("practice_sets").select("id, title, pdf_key, question_count").eq("id", id).maybeSingle();
    if (!data) return { success: true, data: null };
    const { error } = await admin.from("practice_sets").delete().eq("id", id);
    if (error) return fail(`মোছা যায়নি: ${error.message}`);
    await deleteR2File(data.pdf_key);
    await createAuditLog({
      actorProfileId: profile.id,
      action: "PRACTICE_SET_DELETED",
      entityType: "practice_sets",
      entityId: id,
      oldValue: { title: data.title, questions: data.question_count },
    });
    refresh();
    return { success: true, data: null };
  } catch (err) {
    return fail(errorMessage(err));
  }
}
