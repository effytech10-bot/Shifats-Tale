import test from "node:test";
import assert from "node:assert";
import { FakeDb } from "./helpers/fake-supabase";
import { parseStudentLogin, studentLoginSchema } from "../src/lib/practice/self-exam";
import { findStudentAuthUserByCode } from "../src/lib/practice/student-app";

test("login schema takes the new login field or the old email field", () => {
  assert.ok(studentLoginSchema.safeParse({ login: "ST-2026-000123", password: "x" }).success);
  assert.ok(studentLoginSchema.safeParse({ email: "a@b.com", password: "x" }).success);
  assert.ok(!studentLoginSchema.safeParse({ password: "x" }).success);
  assert.ok(!studentLoginSchema.safeParse({ login: "a@b.com", password: "" }).success);
});

test("parseStudentLogin tells an email from a student ID", () => {
  assert.deepStrictEqual(parseStudentLogin("  Rahim@Example.com "), { kind: "email", email: "rahim@example.com" });
  assert.deepStrictEqual(parseStudentLogin("ST-2026-000123"), { kind: "code", code: "ST-2026-000123" });
  assert.deepStrictEqual(parseStudentLogin("st-২০২৬-০০০১২৩"), { kind: "code", code: "st-2026-000123" });
  assert.deepStrictEqual(parseStudentLogin("ST 2026 000123"), { kind: "code", code: "ST2026000123" });
  assert.strictEqual(parseStudentLogin("not an email@"), null);
  assert.strictEqual(parseStudentLogin(""), null);
  assert.strictEqual(parseStudentLogin("ST%"), null);
  assert.strictEqual(parseStudentLogin("-ST"), null);
});

function seed() {
  const db = new FakeDb();
  db.seed("profiles", [
    { id: "p1", auth_user_id: "u1", role: "STUDENT" },
    { id: "p2", auth_user_id: "u2", role: "STUDENT" },
    { id: "p3", auth_user_id: "u3", role: "TEACHER" },
  ]);
  db.seed("student_profiles", [
    { id: "s1", profile_id: "p1", student_code: "ST-2026-000123" },
    { id: "s2", profile_id: "p2", student_code: "ST-2026-000124" },
    { id: "s3", profile_id: "p3", student_code: "T-1" },
  ]);
  return db;
}

test("findStudentAuthUserByCode finds the exact ID and the same ID in another case", async () => {
  const db = seed();
  assert.strictEqual(await findStudentAuthUserByCode(db, "ST-2026-000123"), "u1");
  assert.strictEqual(await findStudentAuthUserByCode(db, "st-2026-000124"), "u2");
});

test("findStudentAuthUserByCode returns null for unknown, partial, wildcard or non-student IDs", async () => {
  const db = seed();
  assert.strictEqual(await findStudentAuthUserByCode(db, "ST-2026-999999"), null);
  assert.strictEqual(await findStudentAuthUserByCode(db, "000123"), null);
  assert.strictEqual(await findStudentAuthUserByCode(db, "ST-2026-00012_"), null);
  assert.strictEqual(await findStudentAuthUserByCode(db, "T-1"), null);
});

test("findStudentAuthUserByCode refuses an ID that matches two students only by letter case", async () => {
  const db = seed();
  db.seed("student_profiles", [{ id: "s4", profile_id: "p2", student_code: "ab-1" }]);
  db.seed("student_profiles", [{ id: "s5", profile_id: "p1", student_code: "AB-1" }]);
  assert.strictEqual(await findStudentAuthUserByCode(db, "Ab-1"), null);
  assert.strictEqual(await findStudentAuthUserByCode(db, "AB-1"), "u1");
});
