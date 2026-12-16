import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { safeRedirectPath } from "../src/lib/safe-redirect";
import { resolveUserDestination } from "../src/lib/supabase/auth";

const read = (path: string) => readFileSync(path, "utf8");

function mockClient(options: {
  claims?: { sub?: string; email?: string } | null;
  claimsError?: Error | null;
  profile?: any;
}) {
  let getUserCalls = 0;
  const builder = (table: string) => {
    const b: any = {
      select: () => b,
      eq: () => b,
      maybeSingle: async () =>
        table === "profiles" ? { data: options.profile ?? null, error: null } : { data: null, error: null },
    };
    return b;
  };
  return {
    client: {
      auth: {
        getClaims: async () =>
          options.claimsError
            ? { data: null, error: options.claimsError }
            : { data: options.claims ? { claims: options.claims } : null, error: null },
        getUser: async () => {
          getUserCalls += 1;
          return { data: { user: null }, error: null };
        },
      },
      from: builder,
    },
    getUserCalls: () => getUserCalls,
  };
}

test("Login speed and safety", async (t) => {
  await t.test("redirect after login stays on this site", () => {
    assert.equal(safeRedirectPath("/teacher/exams"), "/teacher/exams");
    assert.equal(safeRedirectPath("/student/results?tab=self"), "/student/results?tab=self");
    assert.equal(safeRedirectPath(null), null);
    assert.equal(safeRedirectPath(""), null);
    assert.equal(safeRedirectPath("https://evil.example"), null);
    assert.equal(safeRedirectPath("//evil.example/teacher"), null);
    assert.equal(safeRedirectPath("/\\evil.example"), null);
    assert.equal(safeRedirectPath("javascript:alert(1)"), null);
    assert.equal(safeRedirectPath("/login"), null);
    assert.equal(safeRedirectPath("/login?redirect=/teacher"), null);
    assert.equal(safeRedirectPath("/login-help"), "/login-help");
  });

  await t.test("uses the verified token claims instead of a getUser() round trip", async () => {
    const profile = { id: "p1", auth_user_id: "u1", role: "TEACHER", account_status: "ACTIVE" };
    const m = mockClient({ claims: { sub: "u1", email: "t@example.com" }, profile });
    const result = await resolveUserDestination(m.client);
    assert.equal(result.destination, "TEACHER_DASHBOARD");
    assert.equal(result.user.id, "u1");
    assert.equal(m.getUserCalls(), 0);
  });

  await t.test("a token that fails verification is signed out", async () => {
    const m = mockClient({ claimsError: new Error("invalid JWT") });
    assert.equal((await resolveUserDestination(m.client)).destination, "UNAUTHENTICATED");
    const empty = mockClient({ claims: null });
    assert.equal((await resolveUserDestination(empty.client)).destination, "UNAUTHENTICATED");
  });

  await t.test("a disabled profile is still stopped with a valid token", async () => {
    const profile = { id: "p1", auth_user_id: "u1", role: "TEACHER", account_status: "DISABLED" };
    const m = mockClient({ claims: { sub: "u1" }, profile });
    assert.equal((await resolveUserDestination(m.client)).destination, "ACCOUNT_DISABLED");
  });

  await t.test("one auth resolution per request, shared by layout and page", () => {
    const auth = read("src/lib/supabase/auth.ts");
    assert.match(auth, /import \{ cache \} from "react";/);
    assert.match(auth, /const resolveForCurrentRequest = cache\(/);
  });

  await t.test("login navigates once, without an extra server refresh", () => {
    const view = read("src/app/(auth)/login/login-view.tsx");
    assert.doesNotMatch(view, /router\.refresh\(\)/);
    assert.match(view, /safeRedirectPath\(searchParams\.get\("redirect"\)\)/);
    assert.match(view, /window\.location\.replace\(/);
  });

  await t.test("proxy checks the token with getClaims", () => {
    const proxy = read("src/proxy.ts");
    assert.match(proxy, /supabase\.auth\.getClaims\(\)/);
    assert.doesNotMatch(proxy, /supabase\.auth\.getUser\(\)/);
  });

  await t.test("dashboards load their data in parallel", () => {
    assert.match(read("src/app/teacher/page.tsx"), /await Promise\.all\(\[/);
    const student = read("src/app/student/page.tsx");
    assert.equal(student.match(/await Promise\.all\(\[/g)?.length, 2);
  });

  await t.test("one unread notification count per page, filtered to the user", () => {
    const hook = read("src/components/dashboard/use-unread-notifications.ts");
    assert.match(hook, /filter: `user_id=eq\.\$\{profileId\}`/);
    for (const path of [
      "src/components/dashboard/dashboard-header.tsx",
      "src/components/dashboard/teacher-sidebar.tsx",
      "src/components/dashboard/student-sidebar.tsx",
    ]) {
      const source = read(path);
      assert.doesNotMatch(source, /auth\.getUser\(\)/, path);
      assert.doesNotMatch(source, /postgres_changes/, path);
    }
    assert.match(read("src/components/dashboard/teacher-shell.tsx"), /useUnreadNotificationCount\(profileId\)/);
    assert.match(read("src/components/dashboard/student-shell.tsx"), /useUnreadNotificationCount\(profileId\)/);
  });
});
