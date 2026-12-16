/**
 * Who may use which part of the teacher area.
 *
 * TEACHER is the main (admin) account: there is only one, and it sees every
 * page. STAFF accounts are made by the main teacher (Staff Accounts page) and
 * work in the teacher area too, except the pages listed below: the overview,
 * student and batch management, the payment ledger, finance, and the general
 * reports page (it shows enrollment and payment reports).
 *
 * Pure functions with no imports, so the sidebar (client), the server guards
 * and the node tests all use the same rules.
 */

export type AppRole = "STUDENT" | "TEACHER" | "STAFF";

/** Where a staff member lands instead of the overview. */
export const STAFF_HOME = "/teacher/exams";

/** Shown when a staff member opens a page that only the main teacher may use. */
export const STAFF_NO_ACCESS = "/teacher/no-access";

/** The main teacher account (the only admin). */
export function isAdminTeacherRole(role: string | null | undefined): boolean {
  return role === "TEACHER";
}

export function isStaffRole(role: string | null | undefined): boolean {
  return role === "STAFF";
}

/** The main teacher or a staff member: anyone who works in the teacher area. */
export function isTeacherAreaRole(role: string | null | undefined): boolean {
  return isAdminTeacherRole(role) || isStaffRole(role);
}

/** Dashboard home for a teacher-area account. */
export function teacherHomeFor(role: string | null | undefined): string {
  return isStaffRole(role) ? STAFF_HOME : "/teacher";
}

const SEGMENT = "[^/]+";

/**
 * Teacher pages a staff member may not open. Pages inside these folders that
 * staff need for their own work stay open: a student's exam history
 * (/teacher/students/<id>/results) and a batch's materials, announcements and
 * exams (/teacher/batches/<id>/materials|announcements|exams).
 */
const STAFF_BLOCKED_PATTERNS: RegExp[] = [
  /^\/teacher$/, // Overview
  /^\/teacher\/staff(\/.*)?$/, // Staff Accounts (main teacher only)
  /^\/teacher\/students$/,
  new RegExp(`^/teacher/students/${SEGMENT}$`),
  new RegExp(`^/teacher/students/${SEGMENT}/edit(/.*)?$`),
  new RegExp(`^/teacher/students/${SEGMENT}/payments(/.*)?$`),
  /^\/teacher\/enrollments(\/.*)?$/,
  /^\/teacher\/batches$/,
  /^\/teacher\/batches\/new(\/.*)?$/,
  new RegExp(`^/teacher/batches/${SEGMENT}$`),
  new RegExp(`^/teacher/batches/${SEGMENT}/edit(/.*)?$`),
  new RegExp(`^/teacher/batches/${SEGMENT}/students(/.*)?$`),
  new RegExp(`^/teacher/batches/${SEGMENT}/payments(/.*)?$`),
  /^\/teacher\/payments(\/.*)?$/,
  /^\/teacher\/finance(\/.*)?$/,
  /^\/teacher\/reports$/, // enrollment and payment reports; Academic Reports stay open
];

function normalisePath(pathname: string): string {
  const path = pathname.split(/[?#]/)[0] || "/";
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

/** True when a staff member must not open this teacher-area path. */
export function isStaffBlockedPath(pathname: string): boolean {
  const path = normalisePath(pathname);
  return STAFF_BLOCKED_PATTERNS.some((pattern) => pattern.test(path));
}

/** May an account with this role open this teacher-area path? */
export function canOpenTeacherPath(role: string | null | undefined, pathname: string): boolean {
  if (isAdminTeacherRole(role)) return true;
  if (isStaffRole(role)) return !isStaffBlockedPath(pathname);
  return false;
}
