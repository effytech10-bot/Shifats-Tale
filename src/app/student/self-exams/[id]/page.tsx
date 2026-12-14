import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronRight, Download, Smartphone } from "lucide-react";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { uuid } from "@/lib/practice/model";
import { attemptsFor, selfExamForStudent, SelfExamNotReady, type AttemptSummary } from "@/lib/practice/self-exam-service";
import { bnNumber } from "@/lib/practice/self-exam";

export const dynamic = "force-dynamic";

const toBn = (n: number) => n.toLocaleString("bn-BD");
const bnDateTime = (iso: string) =>
  new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" }).format(new Date(iso));

/** One self exam: how to take it, and the student's own submitted sheets. The sheet's QR code opens this page. */
export default async function StudentSelfExamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { destination, studentProfile } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect(`/login?redirect=/student/self-exams/${encodeURIComponent(id)}`);
  if (destination === "PENDING_APPROVAL") redirect("/pending-approval");
  if (destination === "ACCOUNT_DISABLED") redirect("/account-disabled");
  if (destination !== "STUDENT_DASHBOARD" || !studentProfile) redirect("/login?error=invalid_profile");
  if (!uuid.safeParse(id).success) notFound();

  const admin = createAdminClient();
  // eslint-disable-next-line react-hooks/purity
  const now = new Date();
  const exam = await selfExamForStudent(admin, id.toLowerCase(), studentProfile.id, now);
  if (!exam) notFound();
  let attempts: AttemptSummary[] = [];
  try {
    attempts = await attemptsFor(admin, exam.id, studentProfile.id);
  } catch (err) {
    if (!(err instanceof SelfExamNotReady)) throw err;
  }
  const left = exam.maxAttempts ? Math.max(exam.maxAttempts - attempts.length, 0) : null;

  return (
    <div className="mx-auto max-w-[900px] space-y-6 pb-12 font-bengali">
      <DashboardPageHeader title={exam.title} description={[exam.senderName, exam.subject, exam.chapters].filter(Boolean).join(" · ")} />

      <section className="grid gap-3 sm:grid-cols-4">
        {[
          ["প্রশ্ন", toBn(exam.questionCount)],
          ["প্রতি প্রশ্নে", `${bnNumber(exam.marksPerQuestion)} নম্বর`],
          ["ভুল উত্তরে", exam.negativeMarks > 0 ? `−${bnNumber(exam.negativeMarks)}` : "কাটে না"],
          ["সময়", exam.durationMinutes ? `${toBn(exam.durationMinutes)} মিনিট` : "যত লাগে"],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-line bg-card p-4">
            <p className="text-sm text-muted">{k}</p>
            <p className="mt-1 text-xl font-bold text-text">{v}</p>
          </div>
        ))}
      </section>

      {exam.note && <p className="rounded-2xl bg-sunken px-4 py-3 text-[15px] text-text">{exam.note}</p>}

      {exam.open ? (
        <section className="rounded-2xl border border-line bg-card p-5">
          <h2 className="text-lg font-bold text-text">কীভাবে দেবে</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-[15px] text-text">
            <li>PDF নামাও আর প্রিন্ট করো। শুধু শেষ পাতার OMR শিট প্রিন্ট করলেও চলে, প্রশ্ন ফোনে পড়তে পারো।</li>
            <li>ঘড়ি ধরে প্রশ্ন পড়ে শিটে বৃত্ত ভরাট করো। রোল লেখা লাগবে না।</li>
            <li>
              OMR স্ক্যানার অ্যাপ খোলো, <b>আমি ছাত্র</b> বাছো, সাইটের ইমেইল-পাসওয়ার্ড দিয়ে লগইন করো।
            </li>
            <li>অ্যাপে শিটের QR কোড স্ক্যান করো, তারপর পুরো শিটের ছবি তোলো। জমা দিলেই নম্বর আর সঠিক উত্তর দেখাবে।</li>
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={`/api/practice/${exam.id}/pdf?mode=download`}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-base font-semibold text-on-primary hover:bg-primary-dark sm:min-h-10"
            >
              <Download className="h-4 w-4" aria-hidden /> PDF নামাও
            </a>
            <span className="inline-flex items-center gap-2 text-sm text-muted">
              <Smartphone className="h-4 w-4" aria-hidden />
              {left === null ? "যতবার ইচ্ছা দিতে পারো" : left > 0 ? `আর ${toBn(left)} বার দিতে পারবে` : "সব বার দেওয়া হয়ে গেছে"}
            </span>
          </div>
        </section>
      ) : (
        <p className="rounded-2xl bg-warning-soft px-4 py-3 text-[15px] text-warning-ink">এই সেলফ পরীক্ষার সময় শেষ, এখন আর জমা নেয় না।</p>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-text">তোমার জমা</h2>
        {attempts.length === 0 ? (
          <p className="text-[15px] text-muted">এখনো জমা দাওনি। অ্যাপে শিট স্ক্যান করলে এখানে দেখাবে।</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
            {attempts.map((a) => (
              <li key={a.id}>
                <Link href={`/student/self-exams/${exam.id}/attempts/${a.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-sunken">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-text">
                      {toBn(a.attemptNo)} নম্বর বার: {bnNumber(a.score)} / {bnNumber(a.total)}
                    </span>
                    <span className="block text-sm text-muted">
                      সঠিক {toBn(a.correct)} · ভুল {toBn(a.wrong)} · খালি {toBn(a.blank)} · {bnDateTime(a.submittedAt)}
                    </span>
                  </span>
                  <ChevronRight className="h-5 w-5 text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
