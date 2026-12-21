@AGENTS.md

# Shifat's Tales: notes for Claude sessions

This file is the hand-over for any Claude session that works on this repository, or on another project that needs to talk to it. It describes the whole site briefly and the OMR / question bank / practice work (Dec 2026) in detail. The scanner app lives in a second repository, `Arvi-Saleque/OMR-Scanner` (Flutter), which has its own CLAUDE.md with the app side of the same story.

Last checked against the code: `main` after PR #31 (2026-12-14).

## Ground rules

- The owner merges every PR and runs every SQL file in Supabase themselves. Open PRs, never merge them, never run SQL against the live database. GitHub accounts `Arvi-Saleque` and `effytechbd` are both the owner's.
- All UI text a teacher or student sees is Bengali (Bangla script). Code and comments are English; PR titles are English or Bengali.
- `AGENTS.md` (imported above) applies: Next.js here is 16.x with breaking changes; read `node_modules/next/dist/docs/` before using an unfamiliar API.
- `.agents/AGENTS.md` adds the owner's CMS rules: `react-hot-toast` toasts for saves, sync `useState(initialData)` after `router.refresh()`, and every media input offers both "Upload" and "Choose existing".
- UI work follows the owner's UI kit (`Arvi-Saleque/uiux-kit`; a copy with an English summary lives in the Claude project folder `ui-kit/`): tokens only, a Bengali-capable font, body text 16px or more, 48px tap targets, loading / empty / error / confirm / success states, and a mockup with the owner's OK before coding a redesign.
- Never put secret values in code, docs, PRs or chat. Env vars are named below; values live in Vercel, `.env.local` and GitHub secrets.
- This repo is a fork of `adnan-bin-wahid/Shifats-Tale`. It used to have a "Sync from upstream" workflow (`.github/workflows/sync-upstream.yml`) that copied upstream's files over this repo with `rsync --delete`, which would have deleted the OMR code, the question bank, practice and self-exam code, the migrations and this CLAUDE.md. It was removed on 2026-12-15. Do not add it back or write anything that overwrites this repo with upstream's files.
- If upstream changes are ever needed, bring them in by hand with a merge on a branch, never a copy or overwrite, and open a PR for the owner:

  ```bash
  git remote add upstream https://github.com/adnan-bin-wahid/Shifats-Tale.git  # once
  git fetch upstream main
  git checkout -b chore/merge-upstream origin/main
  git merge upstream/main      # fix conflicts, keeping this repo's OMR / qbank / practice code
  npx tsc --noEmit -p . && npm test && npm run build
  git push -u origin chore/merge-upstream   # then open a PR; the owner merges it
  ```

## Stack

- Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, zod, react-hook-form, lucide-react, react-hot-toast, recharts, framer-motion, three.js (home page scene).
- Supabase (Postgres + Auth). Browser code uses the anon key under RLS; server actions and API routes use the service role (`src/lib/supabase/`) after their own teacher or student check.
- Files: Cloudflare R2 through the S3 SDK (`src/lib/r2.ts`, presigned upload and download URLs; `/api/resource?key=` serves CMS files). Cloudinary for CMS images.
- PDFs: `@react-pdf/renderer` for result PDFs. Question papers, practice PDFs and self-exam PDFs are drawn on a canvas in the teacher's browser (no server rendering).
- Hosting: Vercel. Production: www.shifatstales.com.

## Run, test, CI

```bash
npm ci
npm run dev          # http://localhost:3000
npm test             # node --test tests/*.test.ts (via tsx), no database needed
npx tsc --noEmit -p .
npm run build
npx playwright test  # tests/e2e, needs a running app and a test database
```

- `.github/workflows/ci.yml` runs on every PR and every push to `main`: `npm ci`, type check, unit tests, build. Lint runs but only reports (old findings).
- CI uses placeholder Supabase values, so the build must not need real secrets.
- Cloud Claude sessions in this project usually did not run `npm ci` (installing the project's packages needs the owner's yes) and relied on CI for tsc, tests and build. Say so in the PR when that is the case.
- Each feature has a unit test file in `tests/` (`omr-bridge`, `question-bank`, `question-cutting`, `question-cutting-cq`, `question-set-generator`, `compact-paper-layout`, `cq-strip`, `exam-mark-parts`, `pairing-qr`, `practice-sets`, `self-exams`, `self-exam-tap`, `page-guides`, ...). Add one with every change.

### Environment variables (names only)

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only), `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDFLARE_R2_ACCOUNT_ID`, `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_BUCKET_NAME`, `TRUST_CF_CONNECTING_IP` (only `true` behind Cloudflare), `DIRECT_URL` / `DATABASE_URL` (only for `scripts/apply-migration.js`).

## Site map (short)

- Public site `src/app/(public)/`: home, courses, results, materials, gallery, news and events, reviews, contact, about, class routine, academic calendar. Content comes from the CMS (`src/features/website-cms/`, teacher pages under `/teacher/website/*`).
- Teacher dashboard `/teacher/*`: batches, students, enrollments, exams, results, assignments, routine, materials, payments, finance, reports, notifications, audit logs, settings, website CMS, and the OMR work below.
- Student dashboard `/student/*`: batches, routine, exams, results, assignments, payments, notifications, profile, security, and practice / self exams below.
- `/privacy/omr-scanner`: privacy policy of the OMR স্ক্যানার Android app (Google Play links to it). Static text in `src/app/(public)/privacy/omr-scanner/page.tsx`, contact lines from the site settings. Update it, with a new date, before the app collects or sends anything new (see the app repo's CLAUDE.md, "Google Play").
- Older modules (academic management phases, finance, reports, security) have their own tests and migrations from 2026-06/07.

## The OMR / question bank work (Dec 2026)

### Goal and order of work

1. Shifat's Tales first: question bank, MCQ and CQ papers, marks by roll, student and teacher result pages, scanner app. Test with real classes for about two months.
2. Then "Musa sir's project" (another coaching center; its repo is not identified yet).
3. Then a multi-center SaaS (a plan exists in the owner's "shifats-tale-saas" Claude channel). The OMR tables are written so an `org_id` column can be added later.

### End-to-end flow (also shown to teachers at `/teacher/guide`, source `src/content/guides/system.ts`)

1. Batches and students. A roll on any sheet is the last 3 to 6 digits of `student_profiles.student_code`, compared only inside the exam's batch (ACTIVE enrollments).
2. Question bank: upload a paper (photo or PDF), the browser finds and cuts each question, the teacher gives the answer, chapter and topic, and saves to the bank. Questions with answer and chapter become READY, the rest stay DRAFT. Questions can also be typed by hand (MCQ and CQ).
3. Optional practice: send bank questions to batches as a read-only practice PDF, or as a self exam (a PDF ending in an OMR sheet with a QR code) that students answer on the site by tapping, or on paper and scanned with the app's student mode. Self-exam marks never go into real results.
4. Create the exam (`/teacher/exams/new`). Total marks include MCQ and CQ.
5. Set generator: pick questions (by hand or auto), arrange, print up to 4 sets (ক খ গ ঘ), then "পরীক্ষায় যুক্ত করুন" joins the paper to an exam and writes its answer keys into the exam's OMR config, which opens scanning. CQ (সৃজনশীল) questions can go on the same paper: the MCQ sets are built from the MCQ questions alone (keys and OMR unchanged), the CQ section is built once (same in every set, its own header, "যেকোনো Nটি", own time and full marks) and prints after every set or as a separate paper (`src/lib/question-sets/cq.ts`, `buildCqPages` in `lib/layout.ts`). A CQ-only paper is print only; CQ marks still come from the CQ strip or stickers. A paper joined to the wrong exam is taken off with "পরীক্ষা থেকে সরান" on its results page (`unlinkQuestionSetPaperAction`).
6. Exam-day paper: OMR sheets (one per student) and, for CQ, either the CQ bubble strip or the handwritten sticker on each answer script. Print at 100% scale.
7. Scan with the phone app (paired by QR). Each scan is matched by roll and its mark lands in that student's `exam_results`: the MCQ part from the OMR sheet, the CQ part from the strip or sticker. Scans whose roll does not match wait under "Scans that need you" on `/teacher/omr` and on the exam's OMR page.
8. Publish results. Students see total, MCQ, CQ, grade, rank, chapter-wise weakness and per-question answers at `/student/results`; teachers see question analysis and each student's history.

### Features and the PR that added each

Site PRs (all merged into `main`):

| PR | What |
| --- | --- |
| #1 | Security hardening (DB password, `supabase/.temp`, `/api/resource`, dependencies) |
| #2 | OMR bridge: per-exam OMR setup, printable sheets, scanner API `/api/omr/v1` (pair, exams, scans), pairing codes |
| #3 | Question set generator joined to the OMR scanner (sets, answer keys into the OMR config) |
| #4-#14 | Speed, accessibility, SEO, security, Supabase client only for signed-in users, CI and type-checked build |
| #15 | Question bank in the database: class > subject > chapter > topic, tags, CQ, teacher pages |
| #16 | Set generator redesign (3 steps: pick, arrange, finish) |
| #17 | Question bank redesign |
| #18 | Roll digits up to 6; warning before joining a paper to an exam of another subject |
| #19 | MCQ and CQ marks kept apart in `exam_results` |
| #20 | CQ answer-script strip: print, settings, scan API |
| #21 | Student and teacher result pages: MCQ / CQ split, chapter-wise and per-question |
| #22 | Print handwritten roll / marks stickers for CQ exams |
| #23 | MCQ cutting from question papers: light a/b/c/d circles, papers with solutions, phone photos |
| #24 | CQ (সৃজনশীল) cutting from papers into the bank |
| #25 | Pair scanner phones by scanning a QR code (any number of phones) |
| #26 | Compact paper layout in 1, 2 or 3 columns |
| #27 | "গাইড" button on every page and the full system guide (`/teacher/guide`) |
| #28 | Practice PDFs for students |
| #29 | Self exams: teacher sends, student scans in the app and gets marks at once |
| #30 | Separate "real" and "self exam" tabs on result pages |
| #31 | Self exam: answer by tapping on the site |
| #36 | Set generator: CQ (সৃজনশীল) questions on papers, after every set or as a separate paper |
| #34 | "পরীক্ষা থেকে সরান" on a generator paper's results page: takes a paper off the wrong exam (scanning closes, answer keys cleared; refused once MCQ scans were graded with it) |

App PRs that pair with these: #7 (Shifat's Tale tab, pairing, OMR scans; with site #2), #8 (handwritten sticker to Excel), #9 (CQ strips and exam stickers to the site; with site #20 and #22), #10 (QR pairing; with site #25), #11 (student mode; with site #29).

### Where the code is

| Area | Files |
| --- | --- |
| OMR server logic | `src/lib/omr/service.ts` (device auth, scan processing, roll matching, writing results, regrade), `cq-service.ts` (CQ strips), `grading.ts`, `roll.ts`, `tokens.ts`, `validation.ts` (zod), `config.ts`, `key-text.ts`, `http.ts` (`OMR_API_VERSION = 1`) |
| Sheet, strip and sticker geometry | `src/lib/omr/sheet-layout.ts`, `cq-strip-layout.ts`, `sticker-layout.ts`, `code-strip.ts`, `pairing-qr.ts` (each mirrors a Dart file in the app, see "Shared contracts") |
| Teacher OMR pages | `/teacher/omr` (`device-panel.tsx`: pair phones, revoke, scans that need you), `/teacher/exams/[examId]/omr` (setup form, `sheet` print, `cq-strip` print, `cq-sticker` print, scan list), `/teacher/exams/[examId]/results` (`results-manager.tsx`), `/teacher/exams/[examId]/analysis`, `/teacher/students/[studentId]/results` |
| Server actions | `src/app/actions/omr.ts` (save OMR / CQ config, pairing code, revoke device, assign / apply / discard scan), `question-sets.ts` (link paper to exam, paper upload / download, results), `practice.ts`, `self-exam.ts` |
| Question bank and generator UI | `/teacher/question-sets?tab=extract|bank|generate|exams|practice` → `src/features/question-sets/components/QuestionSetStudio.tsx`; `bank/*`, `generator/*` (PickStep, ArrangeStep, FinishStep, AnswerKeyTable) |
| Cutting and layout (pure TS, runs in the browser and in node tests) | `src/features/question-sets/lib/`: `detect.ts` (question detection, port of a Python prototype), `options.ts` (ক খ গ ঘ markers), `crop.ts`, `cq.ts`, `solution.ts`, `items.ts`, `flow.ts` (column flow), `option-arrange.ts`, `layout.ts` (A4 page images at 200 dpi), `scan.ts` (scannable question paper: corner squares, roll boxes, code strip), `practice-pdf.ts`, `omr-sheet-canvas.ts`, `output.ts`, `cloud.ts` |
| Question bank server | `src/lib/question-bank/service.ts` and `model.ts`; image route `/api/question-bank/image/[name]` (teachers only) |
| Generator linking | `src/lib/question-sets/link.ts`, `generator.ts`, `exam-match.ts` |
| Results | `src/lib/results/data.ts`, `src/lib/exams/mark-parts.ts`, `omr-result-context.ts`, `src/components/results/` |
| Practice and self exams | `src/lib/practice/` (`model.ts`, `service.ts`, `self-exam.ts`, `self-exam-service.ts`, `student-app.ts`, `student-api.ts`), `src/features/self-exams/`, student pages `/student/practice`, `/student/self-exams`, `/student/self-exams/[id]`, `.../[id]/answer` (tap), `.../[id]/attempts/[attemptId]` |
| Guides | `src/content/guides/{teacher,student,system}.ts`, `src/components/guide/page-guide.tsx` |
| Legacy | `src/features/question-sets/lib/store.ts` is the old in-browser (IndexedDB) bank, kept so `bank/ImportOld.tsx` can move old questions into the database |

### Database (Supabase) and SQL run order

Migrations live in `supabase/migrations/` and are applied by hand in filename order (SQL editor or Supabase CLI); deploys do not run them. Every OMR-era migration is additive and safe to run twice. The owner ran the ones the live features need. Whether `20261213060000_question_set_paper_set_order.sql` has been run is not confirmed; pages work without it, but multi-set papers then show students only answers, not question text or chapters. Check a column exists before relying on it (verify queries are in the Claude project folder, `shifats-tale-qbank/*/2-verify.sql`). `src/types/database.types.ts` is older than these migrations.

| Migration | Adds |
| --- | --- |
| `20261211000000_public_resource_key_check` | `is_public_resource_key()`: an R2 file is served without login only when published CMS content links to it |
| `20261212000000_omr_bridge` | `omr_exam_configs` (per exam: `sheet_code` 6 chars, `question_count` up to 100, `set_count` 1-4, `roll_digits`, marks per question, negative marks, `answer_keys` jsonb array per set with 0-3 or null, `scanning_open`, `layout_version`), `omr_devices` (paired phones, sha256 `token_hash`, `revoked_at`), `omr_pairing_codes` (one-time, hashed), `omr_scans` (`client_scan_id` unique per device, roll, `set_index`, `answers` 0-3 / null blank / -1 invalid, counts, `status` APPLIED / UNMATCHED / HELD / DISCARDED with `status_reason`, student, enrollment) |
| `20261212010000_testimonials_server_only_insert` | Reviews only through the server action (not OMR) |
| `20261213000000_question_set_papers` | `question_set_papers` (one per exam: title, subject, class, counts, answer keys, `paper_key` in R2) |
| `20261213010000_question_bank` | `qb_classes > qb_subjects > qb_chapters > qb_topics`, `qb_uploads`, `qb_stimuli` (shared উদ্দীপক), `qb_questions` (qtype MCQ / MCQ_MULTI / CQ, `parts` = image crops, options, `answer` 0-3, explanation, `cq_parts`, tags, board, status DRAFT / READY, usage counters). Teachers read; only the service role writes |
| `20261213020000_question_set_paper_questions` | `question_set_papers.question_ids` (for "used in the last 30 days") |
| `20261213030000_omr_roll_six_digits` | Roll digits 3-6 |
| `20261213040000_exam_results_mcq_cq` | `exam_results.mcq_marks`, `cq_marks`, and trigger `sum_exam_result_parts`: when a part is set, `obtained_marks` = their sum |
| `20261213050000_omr_cq_strip` | `omr_cq_configs` (per exam: 20-bit `strip_code`, `roll_digits`, `scanning_open`, `layout_version`), `omr_scans.kind` MCQ / CQ |
| `20261213060000_question_set_paper_set_order` | `question_set_papers.set_question_ids` (bank question per printed number, per set) |
| `20261214000000_practice_sets` | `practice_sets` (kind READ / SELF_EXAM, question ids, answer place END / INLINE / NONE, columns, `pdf_key`, open and close times), `practice_set_batches`, `practice_set_reads`, `record_practice_read()` |
| `20261214010000_self_exams` | `practice_sets` gets marks, negative marks, `duration_minutes`, `max_attempts`; `practice_attempts` (answers, copy of the key, score; source SCAN or WEB; `client_id` makes retries safe), `student_app_tokens`, `submit_practice_attempt()` |

The owner's working copies of these SQL files, with Bengali READMEs and verify queries, are in the Claude project folder (`shifats-tale-qbank/`, `shifats-tale-qbank-sql/`). Subject, chapter and topic seed data (NCTB: SSC general math 17 chapters, higher math 14; HSC physics 1st/2nd paper 10/11, chemistry 5/5, higher math 10/10; 756 topics) was run as SQL from that folder and is not in `supabase/migrations/`. Topic names were not proofread. The class "ভর্তি প্রস্তুতি" has no subjects yet.

RLS pattern for every new table: enable RLS, `SELECT` for `is_active_teacher()` where teachers need it, revoke writes from `anon` and `authenticated`, write only through the service role in server code. Students never read OMR tables directly; student pages read through server code after checking enrollment and `RESULT_PUBLISHED`.

### R2 object keys

- `question-bank/<uuid>.<ext>`: cut question images, served to teachers by `/api/question-bank/image/[name]` and to students of a self exam by `/api/self-exams/[id]/image/[name]`.
- `question-sets/<examId>/paper-<stamp>.pdf`: the printed question paper of an exam.
- `practice-sets/<id>/practice-<stamp>.pdf`: practice and self-exam PDFs, opened through `/api/practice/[id]/pdf` (checks access, counts the download).

### Marks and matching rules

- Roll = last N digits of the student code, N = the exam's roll digits (3-6), left-padded. Matched only among ACTIVE enrollments of the exam's batch. No match → UNMATCHED (`NO_STUDENT`); two students with the same roll → `AMBIGUOUS_ROLL`.
- The newest scan of a student wins; older ones become HELD. A scan is also HELD with a reason when results are published, there is no answer key, or the mark is over the exam total (`OVER_TOTAL`) or the CQ full marks (`OVER_CQ_FULL`).
- An OMR scan writes only `mcq_marks`; a CQ strip or sticker writes only `cq_marks`; the trigger keeps `obtained_marks` as their sum. Marks typed by hand still work.
- Answer per question: 0-3 = ক-ঘ, null = blank, -1 = invalid (more than one). Key: 0-3, or null = not counted. Negative marking is set per exam.
- Changing an answer key regrades the exam's scans (`regradeExamScans`).
- Self exams are marked on the server and never written to `exam_results`. Answers: 0-3, -1 blank, -2 more than one. Up to 100 questions, attempt limit up to 50, rate limit 30 submits per 10 minutes per student. Practice PDFs: up to 1000 questions, 30 batches, 80 MB (warning above 20 MB).

### Scanner API for the phone app: `/api/omr/v1/*`

The app never talks to Supabase directly. JSON in and out; answers carry the API version (`OMR_API_VERSION = 1`, bump it on breaking changes).

Teacher phones (device token `omr_...` as `Authorization: Bearer`):

| Route | Use |
| --- | --- |
| `POST /pair` `{ code, deviceName }` | Swap a one-time 8-character pairing code (valid 10 minutes) for a device token, returned only once |
| `GET /me` | Check the token; name of this phone |
| `GET /exams` | Every open OMR exam with config and answer keys (the app grades offline) |
| `POST /scans` `{ scans: [{ clientScanId, examId, roll, setIndex, answers, reviewedCount, scannedAt }] }` | Up to 50 MCQ scans; `clientScanId` makes retries safe; each scan gets its own outcome |
| `GET /cq-exams` | Exams with CQ strips: strip code, roll digits, CQ full marks, scan layout |
| `POST /cq-scans` `{ scans: [{ clientScanId, examId, stripCode?, roll, marks, reviewedCount, scannedAt }] }` | Up to 50 CQ strip or sticker results (marks whole or half) |

Pairing QR text (shown on `/teacher/omr`): `omrscanner://pair?site=<url-encoded https origin>&code=<8 chars>`.

Student mode (student token `stu_...`, only its hash is stored, stops after 120 idle days, at most 5 phones per student):

| Route | Use |
| --- | --- |
| `POST /student/login` `{ login, password, deviceName }` (older app builds send `email` instead of `login`) | Site email or student ID (`student_profiles.student_code`, exact or any letter case, Bangla digits allowed) and password; an ID is turned into the account's auth email on the server, then checked by Supabase Auth and not stored. Wrong ID and wrong password get the same answer |
| `POST /student/logout`, `GET /student/me` | End the sign-in; who is signed in |
| `GET /student/self-exams` | The student's self exams with their attempts |
| `GET /student/self-exams/:id` | One self exam (the app opens it from the sheet's QR, which is `<origin>/student/self-exams/<id>`) |
| `POST /student/self-exams/:id/attempts` `{ clientId, answers }` | Submit a scanned sheet; returns the score and the right answers |
| `GET /student/attempts/:id` | One marked sheet, for the app's history |

### Shared contracts with the app (change both repos together)

| Site file | App file | Version |
| --- | --- | --- |
| `src/lib/omr/sheet-layout.ts` (line-for-line port) | `lib/core/sheet_layout.dart` | `SHEET_LAYOUT_VERSION = 1` / `SheetConfig.layoutVersion`, stored in `omr_exam_configs.layout_version` |
| `src/lib/omr/code-strip.ts`, `src/features/question-sets/lib/scan.ts` | `lib/core/paper/code_strip.dart` | 32 cells: guard 1 0, 20-bit code, 2-bit set, CRC-6 (x^6 + x + 1), guard 0 1 |
| `src/lib/omr/cq-strip-layout.ts` (`cqStripScanLayout`, sent by `/cq-exams`) | `lib/core/cq/cq_strip_layout.dart` | `CQ_STRIP_LAYOUT_VERSION = 1` |
| `src/lib/omr/sticker-layout.ts` | `lib/core/sticker/sticker_layout.dart` | `STICKER_LAYOUT_VERSION = 1` (exam sticker = the exam's CQ strip code with set 1; generic sticker = code 0xFFFFF with set 3) |
| `src/lib/omr/pairing-qr.ts` | `lib/core/pairing_qr.dart` | QR format above |
| `src/features/question-sets/lib/scan.ts` (question-paper page layout in mm) | `lib/core/paper/paper_layout.dart`, `paper_scanner.dart` | |
| `src/lib/practice/self-exam.ts` (`selfExamUrl`, sheet config with roll digits 3) | `lib/models/self_exam.dart` | |

Paper sizes: OMR sheet A4, up to 100 questions, 4 options, 1-4 sets. CQ strip 194 × 62 mm, 4 per A4. Sticker 99 × 38 mm, 14 per A4 (2 × 7 label sheet). Print at 100% scale.

### Not tested yet, and open items (as of 2026-12-14)

- Nothing has been tested with a real phone, real printed paper, pens and camera: OMR sheets, question-paper marking, CQ strips, stickers, QR pairing, student mode. Scanner accuracy figures come from synthetic photos. The owner has a step-by-step test checklist (a Claude Doc in the project).
- Size and time of a 1000-question practice PDF not measured in a real browser.
- No button to unlink a paper from an exam. One physics paper is still linked to a chemistry exam ("Chemical Changes Part-01"). The generator's finish step pre-selects an exam; stopping that was offered, not decided.
- CQ in the set generator has not been printed on paper yet; typed CQ (no picture) prints as plain text with marks at the right. Joining a paper sends at most 100 question ids (DB check), MCQ first.
- Results and OMR pages have not been redesigned with the UI kit.
- The app's student mode has no tap-to-answer grid (the site has one, PR #31).
- Class "ভর্তি প্রস্তুতি" is empty; seeded chapter and topic names not proofread.
- Papers printed but not linked to an exam do not count as "used lately".

## For other projects that want to plug in

- As a scanner client: implement the `/api/omr/v1` contract above (pair with a code or QR from `/teacher/omr`, keep the device token, GET exams, POST scans with your own `clientScanId`). That is all the Flutter app does; nothing else is needed on the site.
- As a student client: use `/api/omr/v1/student/*` with the student's site login.
- Reading data: server code with the service role can read `exam_results` (`mcq_marks`, `cq_marks`, `obtained_marks`), `omr_scans`, `qb_*`, `practice_*`. Do not open these tables to `anon`; follow the RLS pattern above.
- Reusing printing and scanning: the layout files under "Shared contracts" are pure functions (no DOM) and can be copied; keep the version constants in step.
- Multi-center (Musa sir, SaaS): planned as an `org_id` on the OMR and bank tables plus per-center device pairing; not started.
- The same app also serves the owner's Effy Tech website (its own Supabase project, tables `qs_teachers` and `qs_exam_sets`) through its "প্রশ্নপত্র (অনলাইন)" tab. The question cutting and set generator code here started as a copy of Effy Tech's.
