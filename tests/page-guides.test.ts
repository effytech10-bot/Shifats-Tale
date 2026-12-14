import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { boldParts, guideFor, guideRules, resolveHref, systemStages } from "../src/content/guides/index";
import { findGuide, pathMatches } from "../src/content/guides/match";
import type { GuideLink, PageGuide } from "../src/content/guides/types";

const appDir = new URL("../src/app/", import.meta.url);

/** True when a dashboard path ("/teacher/exams/*" or "/teacher/exams/abc") has a page.tsx in src/app. */
function routeExists(path: string): boolean {
  const segs = path.split("?")[0].split("/").filter(Boolean);
  let dirs = [appDir];
  for (const seg of segs) {
    const next: URL[] = [];
    for (const d of dirs) {
      for (const entry of readdirSync(d, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const dynamic = entry.name.startsWith("[");
        if (entry.name === seg || dynamic) {
          next.push(new URL(`${entry.name}/`, d));
        }
      }
    }
    dirs = next;
  }
  return dirs.some((d) => existsSync(new URL("page.tsx", d)));
}

const allGuides = [...new Set(guideRules.map((r) => r.guide))];
const linksOf = (g: PageGuide): GuideLink[] => [g.before, g.after].filter((l): l is GuideLink => !!l);

describe("page guides: matching", () => {
  it("matches whole paths segment by segment, * for one segment", () => {
    assert.equal(pathMatches("/teacher/exams/*", "/teacher/exams/abc"), true);
    assert.equal(pathMatches("/teacher/exams/*", "/teacher/exams/abc/"), true);
    assert.equal(pathMatches("/teacher/exams/*", "/teacher/exams/abc/omr"), false);
    assert.equal(pathMatches("/teacher/exams/*/omr", "/teacher/exams/abc/omr?x=1"), true);
    assert.equal(pathMatches("/teacher/exams", "/teacher/exams/new"), false);
  });

  it("picks the guide by page and by ?tab=", () => {
    const qs = "/teacher/question-sets";
    assert.equal(guideFor("TEACHER", qs, null)?.id, "t-qbank");
    assert.equal(guideFor("TEACHER", qs, "bank")?.id, "t-qbank");
    assert.equal(guideFor("TEACHER", qs, "extract")?.id, "t-upload-cut");
    assert.equal(guideFor("TEACHER", qs, "answer")?.id, "t-upload-answer");
    assert.equal(guideFor("TEACHER", qs, "generate")?.id, "t-generator");
    assert.equal(guideFor("TEACHER", qs, "exams")?.id, "t-papers");
    assert.equal(guideFor("TEACHER", qs, "practice")?.id, "t-practice");
    assert.equal(guideFor("STUDENT", "/student/practice")?.id, "s-practice");
    assert.equal(guideFor("STUDENT", "/student/self-exams")?.id, "s-self-exams");
    assert.equal(guideFor("STUDENT", "/student/self-exams/x1")?.id, "s-self-exams");
    assert.equal(guideFor("STUDENT", "/student/self-exams/x1/attempts/a1")?.id, "s-self-exam-result");
    assert.equal(guideFor("TEACHER", "/teacher/exams/new")?.id, "t-exam-new");
    assert.equal(guideFor("TEACHER", "/teacher/exams/e1")?.id, "t-exam-results");
    assert.equal(guideFor("TEACHER", "/teacher/exams/e1/omr")?.id, "t-exam-omr");
    assert.equal(guideFor("TEACHER", "/teacher/exams/e1/omr/cq-sticker")?.id, "t-cq-sticker");
    assert.equal(guideFor("TEACHER", "/teacher/omr")?.id, "t-omr-scanner");
    assert.equal(guideFor("STUDENT", "/student/batches/b1/exams/e1")?.id, "s-exam");
    assert.equal(guideFor("STUDENT", "/teacher/omr"), null);
    assert.equal(guideFor("TEACHER", "/teacher/finance"), null);
  });

  it("tries rules in order", () => {
    const a = { id: "a", title: "", summary: "", steps: [] } as PageGuide;
    const b = { ...a, id: "b" };
    const rules = [
      { role: "TEACHER" as const, path: "/x", tabs: ["one"], guide: a },
      { role: "TEACHER" as const, path: "/x", guide: b },
    ];
    assert.equal(findGuide(rules, "TEACHER", "/x", "one")?.id, "a");
    assert.equal(findGuide(rules, "TEACHER", "/x", "two")?.id, "b");
    assert.equal(findGuide(rules, "TEACHER", "/x")?.id, "b");
  });

  it("fills * in a link from the current path", () => {
    assert.equal(resolveHref("/teacher/exams/*/omr", "/teacher/exams/e9/analysis"), "/teacher/exams/e9/omr");
    assert.equal(resolveHref("/teacher/exams", "/anything"), "/teacher/exams");
    assert.equal(resolveHref("/teacher/exams/*/omr", "/teacher"), null);
  });

  it("splits **bold** parts", () => {
    assert.deepEqual(boldParts("চাপুন **সেভ করুন** তারপর"), [
      ["চাপুন ", false],
      ["সেভ করুন", true],
      [" তারপর", false],
    ]);
  });
});

describe("page guides: content", () => {
  it("every guide has a unique id, a summary and 3 to 6 steps", () => {
    const ids = allGuides.map((g) => g.id);
    assert.equal(new Set(ids).size, ids.length, "duplicate guide id");
    for (const g of allGuides) {
      assert.ok(g.title && g.summary, `${g.id}: title and summary`);
      assert.ok(g.steps.length >= 3 && g.steps.length <= 6, `${g.id}: ${g.steps.length} steps`);
      for (const text of [...g.steps, ...(g.mistakes ?? []).flatMap((m) => [m.problem, m.fix])]) {
        assert.equal(text.split("**").length % 2, 1, `${g.id}: unclosed ** in "${text}"`);
      }
    }
  });

  it("every guide's page exists", () => {
    for (const r of guideRules) assert.ok(routeExists(r.path), `no page for ${r.path}`);
  });

  it("every before/after link and system guide link opens a page that exists", () => {
    const links = [...allGuides.flatMap(linksOf), ...systemStages.flatMap((s) => s.links)];
    for (const l of links) assert.ok(routeExists(l.href), `no page for link ${l.href}`);
    assert.ok(routeExists("/teacher/guide"));
  });

  it("a * in a link only appears where the guide's own page has that segment", () => {
    for (const r of guideRules) {
      for (const l of linksOf(r.guide)) {
        const sample = r.path.replace(/\*/g, "id1");
        assert.notEqual(resolveHref(l.href, sample), null, `${r.guide.id}: ${l.href} cannot be filled from ${r.path}`);
      }
    }
  });

  it("only print pages place their own button, and those pages render it", () => {
    for (const r of guideRules.filter((x) => x.guide.ownButton)) {
      const file = new URL(`${r.path.replace(/^\//, "").replace("/*/", "/[examId]/")}/page.tsx`, appDir);
      assert.match(readFileSync(file, "utf8"), /<GuideButton variant="toolbar" \/>/, r.path);
    }
  });
});

describe("page guides: wiring", () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  it("both shells provide the guide and the header shows its button", () => {
    assert.match(read("src/components/dashboard/teacher-shell.tsx"), /<GuideProvider role="TEACHER">/);
    assert.match(read("src/components/dashboard/student-shell.tsx"), /<GuideProvider role="STUDENT">/);
    assert.match(read("src/components/dashboard/dashboard-header.tsx"), /<GuideButton variant="header" \/>/);
  });
  it("remembers shown guides in the browser, not the database", () => {
    const src = read("src/components/guide/page-guide.tsx");
    assert.match(src, /localStorage/);
    assert.doesNotMatch(src, /supabase/);
  });
});
