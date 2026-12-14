import { CheckCircle2, CircleSlash, XCircle } from "lucide-react";
import type { AttemptDetail, QuestionView } from "@/lib/practice/self-exam-service";
import { OPTION_BN, answerLabel, bnNumber } from "@/lib/practice/self-exam";

const toBn = (n: number) => n.toLocaleString("bn-BD");
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

function Images({ keys, sizes, base, alt }: { keys: string[]; sizes: [number, number][]; base: string; alt: string }) {
  if (!keys.length) return null;
  return (
    <div className="space-y-1">
      {keys.map((k, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={k}
          src={base + k.slice("question-bank/".length)}
          width={sizes[i]?.[0]}
          height={sizes[i]?.[1]}
          alt={alt}
          loading="lazy"
          className="h-auto max-w-full rounded-lg bg-white"
        />
      ))}
    </div>
  );
}

function Question({ q, base, no }: { q: QuestionView; base: string; no: number }) {
  return (
    <div className="space-y-2">
      {q.stimulus && (q.stimulus.imageKeys.length > 0 || q.stimulus.text) && (
        <div className="rounded-xl bg-sunken p-3">
          <Images keys={q.stimulus.imageKeys} sizes={q.stimulus.sizes} base={base} alt="উদ্দীপক" />
          {q.stimulus.text && <p className="whitespace-pre-wrap text-[15px] text-text">{q.stimulus.text}</p>}
        </div>
      )}
      <Images keys={q.imageKeys} sizes={q.sizes} base={base} alt={`প্রশ্ন ${toBn(no)}`} />
      {q.imageKeys.length === 0 && q.text && <p className="whitespace-pre-wrap text-[15px] text-text">{q.text}</p>}
      {q.imageKeys.length === 0 && q.options.some(Boolean) && (
        <ol className="grid gap-1 text-[15px] text-text sm:grid-cols-2">
          {q.options.map((o, i) => (
            <li key={i}>
              ({OPTION_BN[i]}) {o}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** A marked self-exam sheet: score cards, then each question with the student's and the right answer. */
export function SelfExamResult({ detail, imageBase, who = "student" }: { detail: AttemptDetail; imageBase: string; who?: "student" | "teacher" }) {
  const { attempt, questions, exam } = detail;
  return (
    <div className="space-y-6">
      <section className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-line bg-card p-4 sm:col-span-1">
          <p className="text-sm text-muted">নম্বর</p>
          <p className="mt-1 text-2xl font-bold text-text">
            {bnNumber(attempt.score)} <span className="text-base font-semibold text-muted">/ {bnNumber(attempt.total)}</span>
          </p>
        </div>
        {[
          ["সঠিক", attempt.correct, "text-success-ink"],
          ["ভুল", attempt.wrong, "text-danger-ink"],
          ["খালি", attempt.blank, "text-muted"],
        ].map(([k, v, c]) => (
          <div key={k as string} className="rounded-2xl border border-line bg-card p-4">
            <p className="text-sm text-muted">{k}</p>
            <p className={cx("mt-1 text-2xl font-bold", c as string)}>{toBn(v as number)}</p>
          </div>
        ))}
      </section>
      {exam.negativeMarks > 0 && (
        <p className="text-sm text-muted">
          প্রতিটা সঠিকে +{bnNumber(exam.marksPerQuestion)}, ভুলে −{bnNumber(exam.negativeMarks)}। একাধিক বৃত্ত ভরাট করলে ভুল ধরা হয়।
        </p>
      )}

      <ol className="space-y-4">
        {questions.map((q) => {
          const right = q.status === "RIGHT";
          const blank = q.status === "BLANK";
          const noKey = q.status === "NO_KEY";
          return (
            <li
              key={q.id}
              className={cx(
                "rounded-2xl border bg-card p-4",
                right ? "border-success/40" : blank || noKey ? "border-line" : "border-danger/40"
              )}
            >
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-lg font-bold text-text">{toBn(q.no)}.</span>
                {right && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-sm font-semibold text-success-ink">
                    <CheckCircle2 className="h-4 w-4" aria-hidden /> সঠিক
                  </span>
                )}
                {(q.status === "WRONG" || q.status === "MULTIPLE") && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2.5 py-0.5 text-sm font-semibold text-danger-ink">
                    <XCircle className="h-4 w-4" aria-hidden /> ভুল
                  </span>
                )}
                {blank && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sunken px-2.5 py-0.5 text-sm font-semibold text-muted">
                    <CircleSlash className="h-4 w-4" aria-hidden /> খালি
                  </span>
                )}
                <span className="text-[15px] text-text">
                  {who === "teacher" ? "ছাত্রের উত্তর" : "তোমার উত্তর"}: <b>{answerLabel(q.given)}</b>
                  {noKey ? " · এই প্রশ্নের উত্তর ব্যাংকে নেই, নম্বরে ধরা হয়নি" : <> · সঠিক উত্তর: <b className="text-success-ink">{OPTION_BN[q.correct]}</b></>}
                </span>
              </div>
              {q.question ? (
                <>
                  <Question q={q.question} base={imageBase} no={q.no} />
                  {q.question.explanation && (
                    <div className="mt-3 rounded-xl bg-primary-soft/60 px-3 py-2">
                      <p className="text-sm font-semibold text-primary">ব্যাখ্যা</p>
                      <p className="whitespace-pre-wrap text-[15px] text-text">{q.question.explanation}</p>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted">প্রশ্নটা ব্যাংক থেকে মুছে ফেলা হয়েছে।</p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
