import { isTeacherAreaRole } from "@/lib/roles";
import { NextResponse } from "next/server";
import React from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { getExamResultDocumentData } from "@/lib/exams/result-document-data";
import { ExamResultDocument } from "@/pdf/ExamResultDocument";
import { requireActiveUser, requireActiveStudent } from "@/lib/auth-guards";
import { createAdminClient } from "@/lib/supabase/admin";

const noStore = { "Cache-Control": "private, no-store" };

export async function GET(
  request: Request,
  { params }: { params: Promise<{ examId: string }> }
) {
  try {
    const { examId } = await params;
    const { profile } = await requireActiveUser();

    let data;

    if (isTeacherAreaRole(profile.role)) {
      data = await getExamResultDocumentData(examId);
    } else {
      // A student gets their own result sheet: only for a published exam in a
      // batch they belong to, with the rank and class figures worked out over
      // the whole batch, and only their own row.
      const { studentProfile } = await requireActiveStudent();
      const admin = createAdminClient();

      const { data: exam } = await admin
        .from("exams")
        .select("id, status, batch_id")
        .eq("id", examId)
        .maybeSingle();

      if (!exam || exam.status !== "RESULT_PUBLISHED") {
        return NextResponse.json({ error: "Result has not been published yet." }, { status: 404, headers: noStore });
      }

      const { data: enrollment } = await admin
        .from("enrollments")
        .select("id")
        .eq("student_id", studentProfile.id)
        .eq("batch_id", exam.batch_id)
        .in("status", ["ACTIVE", "COMPLETED"])
        .maybeSingle();

      if (!enrollment) {
        return NextResponse.json({ error: "Access denied" }, { status: 403, headers: noStore });
      }

      const fullData = await getExamResultDocumentData(examId, { client: admin });
      const ownRows = fullData?.results.filter((row) => row.studentId === studentProfile.id) ?? [];
      if (!fullData || ownRows.length === 0) {
        return NextResponse.json({ error: "Result not found" }, { status: 404, headers: noStore });
      }
      data = { ...fullData, results: ownRows.map((row) => ({ ...row, serial: 1 })) };
    }

    if (!data) {
      return NextResponse.json({ error: "Exam data not found" }, { status: 404, headers: noStore });
    }

    const pdfBuffer = await renderToBuffer(React.createElement(ExamResultDocument, { data }) as any);

    const safeTitle = (data.exam.title || "Exam_Result")
      .replace(/[^a-zA-Z0-9_\- ]/g, "")
      .replace(/\s+/g, "_");
    const filename = `${safeTitle}_Results.pdf`;

    return new Response(pdfBuffer as any, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        ...noStore,
      },
    });
  } catch (error: any) {
    if (error?.name === "UnauthorizedError") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: noStore });
    }
    if (error?.name === "ForbiddenError") {
      return NextResponse.json({ error: "Access denied" }, { status: 403, headers: noStore });
    }
    console.error("Error generating official result PDF:", error);
    return NextResponse.json({ error: "Failed to generate PDF" }, { status: 500, headers: noStore });
  }
}
