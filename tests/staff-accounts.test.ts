import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  STAFF_HOME,
  canOpenTeacherPath,
  isAdminTeacherRole,
  isStaffBlockedPath,
  isTeacherAreaRole,
  teacherHomeFor,
} from "../src/lib/roles";
import { resolveUserDestination } from "../src/lib/supabase/auth";
import {
  STAFF_MIGRATION_MISSING,
  createStaffAccount,
  setStaffActive,
  setStaffPassword,
} from "../src/lib/staff/service";

function source(path: string) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

// ---------------------------------------------------------------------------
// Fake service-role client
// ---------------------------------------------------------------------------
type Profile = {
  id: string;
  auth_user_id: string | null;
  full_name: string;
  email: string;
  account_status: string;
  created_at: string;
  role: string;
};

function fakeAdmin(opts: { triggerRole?: string; profiles?: Profile[]; failStudentDelete?: boolean } = {}) {
  const profiles: Profile[] = [...(opts.profiles ?? [])];
  const calls: any[] = [];
  let n = 0;

  const auth = {
    admin: {
      async createUser(args: any) {
        calls.push({ op: "createUser", args });
        if (profiles.some((p) => p.email === args.email)) {
          return { data: null, error: { message: "A user with this email address has already been registered" } };
        }
        n += 1;
        const userId = `auth-${n}`;
        profiles.push({
          id: `00000000-0000-4000-8000-00000000000${n}`,
          auth_user_id: userId,
          full_name: args.user_metadata.full_name,
          email: args.email,
          account_status: "ACTIVE",
          created_at: "2026-12-16T00:00:00Z",
          role: opts.triggerRole ?? (args.app_metadata?.role === "STAFF" ? "STAFF" : "STUDENT"),
        });
        return { data: { user: { id: userId } }, error: null };
      },
      async deleteUser(id: string) {
        calls.push({ op: "deleteUser", id });
        return { error: null };
      },
      async updateUserById(id: string, attrs: any) {
        calls.push({ op: "updateUserById", id, attrs });
        return { data: {}, error: null };
      },
    },
  };

  function from(table: string) {
    const filters: Record<string, any> = {};
    const isNull: string[] = [];
    let update: any = null;
    const q: any = {
      select() {
        return q;
      },
      order() {
        return q;
      },
      eq(col: string, val: any) {
        filters[col] = val;
        return q;
      },
      is(col: string) {
        isNull.push(col);
        return q;
      },
      update(values: any) {
        update = values;
        return q;
      },
      delete() {
        update = { __delete: true };
        return q;
      },
      async maybeSingle() {
        const row = profiles.find((p) => Object.entries(filters).every(([k, v]) => (p as any)[k] === v));
        return { data: row ?? null, error: null };
      },
      async single() {
        const row = profiles.find((p) => Object.entries(filters).every(([k, v]) => (p as any)[k] === v));
        if (row && update) Object.assign(row, update);
        return { data: row ?? null, error: row ? null : { message: "not found" } };
      },
      then(ok: any, bad: any) {
        calls.push({ op: "query", table, filters: { ...filters }, isNull, update });
        const error = opts.failStudentDelete && table === "student_profiles" && update?.__delete
          ? { message: "delete failed" }
          : null;
        return Promise.resolve({ data: [], error }).then(ok, bad);
      },
    };
    return q;
  }

  return { client: { auth, from } as any, calls, profiles };
}

const STAFF_ID = "11111111-1111-4111-8111-111111111111";
const TEACHER_ID = "22222222-2222-4222-8222-222222222222";

function existingProfiles(): Profile[] {
  return [
    {
      id: STAFF_ID,
      auth_user_id: "auth-staff",
      full_name: "Rahim",
      email: "rahim@example.com",
      account_status: "ACTIVE",
      created_at: "2026-12-16T00:00:00Z",
      role: "STAFF",
    },
    {
      id: TEACHER_ID,
      auth_user_id: "auth-teacher",
      full_name: "Teacher",
      email: "teacher@example.com",
      account_status: "ACTIVE",
      created_at: "2026-12-16T00:00:00Z",
      role: "TEACHER",
    },
  ];
}

// ---------------------------------------------------------------------------
describe("Staff role: which pages staff can open", () => {
  it("knows the three roles", () => {
    assert.equal(isAdminTeacherRole("TEACHER"), true);
    assert.equal(isAdminTeacherRole("STAFF"), false);
    assert.equal(isTeacherAreaRole("STAFF"), true);
    assert.equal(isTeacherAreaRole("TEACHER"), true);
    assert.equal(isTeacherAreaRole("STUDENT"), false);
    assert.equal(teacherHomeFor("TEACHER"), "/teacher");
    assert.equal(teacherHomeFor("STAFF"), STAFF_HOME);
  });

  it("blocks the five pages and everything under them", () => {
    for (const path of [
      "/teacher",
      "/teacher/",
      "/teacher/students",
      "/teacher/students/abc",
      "/teacher/students/abc/edit",
      "/teacher/students/abc/payments",
      "/teacher/enrollments",
      "/teacher/batches",
      "/teacher/batches/new",
      "/teacher/batches/abc",
      "/teacher/batches/abc/edit",
      "/teacher/batches/abc/students",
      "/teacher/batches/abc/payments",
      "/teacher/payments",
      "/teacher/payments/new",
      "/teacher/payments/abc",
      "/teacher/finance",
      "/teacher/finance?month=2026-12",
      "/teacher/reports",
      "/teacher/staff",
    ]) {
      assert.equal(isStaffBlockedPath(path), true, path);
      assert.equal(canOpenTeacherPath("STAFF", path), false, path);
      assert.equal(canOpenTeacherPath("TEACHER", path), true, path);
    }
  });

  it("leaves the academic pages open", () => {
    for (const path of [
      "/teacher/exams",
      "/teacher/academic",
      "/teacher/routine",
      "/teacher/assignments",
      "/teacher/materials",
      "/teacher/question-sets?tab=bank",
      "/teacher/omr",
      "/teacher/reports/academic",
      "/teacher/reports/student-progress",
      "/teacher/reports/student-progress/abc",
      "/teacher/students/abc/results",
      "/teacher/batches/abc/exams",
      "/teacher/batches/abc/materials",
      "/teacher/batches/abc/announcements",
      "/teacher/no-access",
    ]) {
      assert.equal(canOpenTeacherPath("STAFF", path), true, path);
    }
  });

  it("hides exactly the five menu items (and Staff Accounts) from staff", () => {
    const sidebar = source("src/components/dashboard/teacher-sidebar.tsx");
    const items = [...sidebar.matchAll(/\{ label: "([^"]+)", href: "([^"]+)"/g)].map((m) => ({
      label: m[1],
      href: m[2],
    }));
    assert.ok(items.length > 10);
    const hidden = items.filter((i) => !canOpenTeacherPath("STAFF", i.href)).map((i) => i.label);
    assert.deepEqual(hidden.sort(), [
      "Finance Management",
      "Manage Batches",
      "Manage Students",
      "Overview",
      "Payment Ledger",
      "Staff Accounts",
    ]);
    assert.match(sidebar, /visibleNavItems\(/);
  });
});

describe("Staff role: sign-in", () => {
  it("sends an active staff member to the teacher area", async () => {
    const supabase: any = {
      auth: {
        async getClaims() {
          return { data: { claims: { sub: "auth-staff", email: "s@example.com" } }, error: null };
        },
        async getUser() {
          return { data: { user: { id: "auth-staff", email: "s@example.com" } }, error: null };
        },
      },
      from() {
        const q: any = {
          select: () => q,
          eq: () => q,
          maybeSingle: async () => ({
            data: { id: STAFF_ID, auth_user_id: "auth-staff", role: "STAFF", account_status: "ACTIVE" },
            error: null,
          }),
        };
        q.single = q.maybeSingle;
        return q;
      },
    };
    const result = await resolveUserDestination(supabase);
    assert.equal(result.destination, "TEACHER_DASHBOARD");
  });

  it("sends staff to Exams after login, not Overview", () => {
    for (const path of ["src/app/(auth)/login/page.tsx", "src/app/(auth)/register/page.tsx"]) {
      assert.match(source(path), /teacherHomeFor\(profile\?\.role\)/, path);
    }
  });
});

describe("Staff role: server-side blocks", () => {
  it("every blocked page checks for staff before loading", () => {
    for (const path of [
      "src/app/teacher/page.tsx",
      "src/app/teacher/students/page.tsx",
      "src/app/teacher/students/[studentId]/page.tsx",
      "src/app/teacher/students/[studentId]/edit/page.tsx",
      "src/app/teacher/students/[studentId]/payments/page.tsx",
      "src/app/teacher/enrollments/page.tsx",
      "src/app/teacher/batches/page.tsx",
      "src/app/teacher/batches/new/page.tsx",
      "src/app/teacher/batches/[batchId]/page.tsx",
      "src/app/teacher/batches/[batchId]/edit/page.tsx",
      "src/app/teacher/batches/[batchId]/students/page.tsx",
      "src/app/teacher/batches/[batchId]/payments/page.tsx",
      "src/app/teacher/payments/page.tsx",
      "src/app/teacher/payments/new/page.tsx",
      "src/app/teacher/payments/[paymentId]/page.tsx",
      "src/app/teacher/finance/page.tsx",
      "src/app/teacher/reports/page.tsx",
      "src/app/teacher/staff/page.tsx",
    ]) {
      assert.match(source(path), /await blockStaffFromPage\(/, path);
    }
  });

  it("student, batch, payment, finance and staff actions are main-teacher only", () => {
    for (const path of [
      "src/app/actions/teacher.ts",
      "src/app/actions/payments.ts",
      "src/app/actions/finance.ts",
      "src/app/actions/staff.ts",
      "src/app/api/finance/export/route.ts",
      "src/app/api/finance/expenses/[expenseId]/receipt/route.ts",
    ]) {
      const text = source(path);
      assert.match(text, /requireAdminTeacher\(\)/, path);
      assert.doesNotMatch(text, /await requireTeacher\(\)/, path);
    }
    const exportRoute = source("src/app/api/reports/export/route.ts");
    assert.match(exportRoute, /isAdminTeacherRole/);
  });

  it("the migration adds STAFF and keeps staff out of money and people writes", () => {
    const sql = source("supabase/migrations/20261216000000_staff_role.sql");
    assert.match(sql, /ADD VALUE IF NOT EXISTS 'STAFF'/);
    assert.match(sql, /role::text IN \('TEACHER', 'STAFF'\)/);
    for (const table of ["payments", "finance_expenses", "finance_expense_categories"]) {
      assert.match(sql, new RegExp(`ON public\\.${table}\\s+AS RESTRICTIVE FOR ALL`), table);
    }
    assert.match(sql, /'profiles', 'student_profiles', 'batches', 'enrollments'/);
    assert.match(sql, /raw_app_meta_data->>'role', ''\) = 'STAFF'/);
    // Live trigger body kept for students.
    assert.match(sql, /new_student_code := 'ST' \|\| year_suffix \|\| LPAD\(next_seq::TEXT, 3, '0'\)/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.update_student_code_admin\(UUID, TEXT\)\s+FROM PUBLIC, anon, authenticated/);
  });

  it("keeps the service role key on the server", () => {
    const manager = source("src/app/teacher/staff/staff-manager.tsx");
    assert.doesNotMatch(manager, /createAdminClient|SERVICE_ROLE/);
    assert.match(manager, /import type \{ StaffRow \}/);
    assert.match(source("src/app/actions/staff.ts"), /^"use server";/);
  });
});

describe("Staff accounts: create, pause, new password", () => {
  it("creates a staff login with the STAFF marker only the server can set", async () => {
    const { client, calls } = fakeAdmin();
    const result = await createStaffAccount(client, {
      fullName: "Karim",
      email: "Karim@Example.com ",
      password: "secret123",
    });
    assert.equal(result.ok, true);
    const create = calls.find((c) => c.op === "createUser");
    assert.equal(create.args.email, "karim@example.com");
    assert.deepEqual(create.args.app_metadata, { role: "STAFF" });
    assert.equal(create.args.email_confirm, true);
  });

  it("turns the student record the trigger made into a staff profile", async () => {
    // Supabase sets app_metadata after the insert, so the trigger makes a student.
    const { client, calls, profiles } = fakeAdmin({ triggerRole: "STUDENT" });
    const result = await createStaffAccount(client, {
      fullName: "Karim",
      email: "karim@example.com",
      password: "secret123",
    });
    assert.equal(result.ok, true);
    assert.equal(profiles[0].role, "STAFF");
    const studentDelete = calls.find((c) => c.op === "query" && c.table === "student_profiles");
    assert.equal(studentDelete.filters.profile_id, profiles[0].id);
    assert.ok(studentDelete.update.__delete);
    assert.ok(!calls.some((c) => c.op === "deleteUser"));
  });

  it("undoes the login if the student record can't be turned into staff", async () => {
    const { client, calls, profiles } = fakeAdmin({ triggerRole: "STUDENT", failStudentDelete: true });
    const result = await createStaffAccount(client, {
      fullName: "Karim",
      email: "karim@example.com",
      password: "secret123",
    });
    assert.equal(result.ok, false);
    assert.notEqual(result.ok || result.message, STAFF_MIGRATION_MISSING);
    assert.equal(profiles[0].role, "STUDENT");
    assert.ok(calls.some((c) => c.op === "deleteUser"));
  });

  it("rejects bad input and a used email", async () => {
    const short = await createStaffAccount(fakeAdmin().client, {
      fullName: "Karim",
      email: "karim@example.com",
      password: "short",
    });
    assert.equal(short.ok, false);

    const { client } = fakeAdmin({ profiles: existingProfiles() });
    const dup = await createStaffAccount(client, {
      fullName: "Rahim",
      email: "rahim@example.com",
      password: "secret123",
    });
    assert.equal(dup.ok, false);
  });

  it("pausing a staff member blocks sign-in and unpairs their OMR phones", async () => {
    const { client, calls, profiles } = fakeAdmin({ profiles: existingProfiles() });
    const result = await setStaffActive(client, STAFF_ID, false);
    assert.equal(result.ok, true);
    const ban = calls.find((c) => c.op === "updateUserById");
    assert.equal(ban.id, "auth-staff");
    assert.notEqual(ban.attrs.ban_duration, "none");
    assert.equal(profiles[0].account_status, "DISABLED");
    const revoke = calls.find((c) => c.op === "query" && c.table === "omr_devices");
    assert.equal(revoke.filters.paired_by, STAFF_ID);
    assert.ok(revoke.update.revoked_at);

    const back = await setStaffActive(client, STAFF_ID, true);
    assert.equal(back.ok, true);
    assert.equal(profiles[0].account_status, "ACTIVE");
  });

  it("never touches the main teacher or a non-staff account", async () => {
    const { client, calls } = fakeAdmin({ profiles: existingProfiles() });
    assert.equal((await setStaffActive(client, TEACHER_ID, false)).ok, false);
    assert.equal((await setStaffPassword(client, TEACHER_ID, "newsecret1")).ok, false);
    assert.equal((await setStaffActive(client, "not-a-uuid", false)).ok, false);
    assert.equal(calls.filter((c) => c.op === "updateUserById").length, 0);
  });

  it("sets a new password for staff", async () => {
    const { client, calls } = fakeAdmin({ profiles: existingProfiles() });
    const result = await setStaffPassword(client, STAFF_ID, "newsecret1");
    assert.equal(result.ok, true);
    const call = calls.find((c) => c.op === "updateUserById");
    assert.deepEqual(call.attrs, { password: "newsecret1" });
  });
});
