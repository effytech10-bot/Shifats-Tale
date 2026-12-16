/**
 * Returns `value` when it is a path on this site ("/teacher/exams"), or null.
 *
 * The login page sends people back to `?redirect=` after they sign in. Without
 * this check a link such as /login?redirect=https://evil.example would send a
 * freshly signed-in teacher or student to another site.
 */
export function safeRedirectPath(value: string | null | undefined): string | null {
  if (!value) return null;
  const path = value.trim();
  if (!path.startsWith("/")) return null;
  // "//host" and "/\host" are read by browsers as another site.
  if (path.startsWith("//") || path.startsWith("/\\")) return null;
  if (/[\u0000-\u001f]/.test(path)) return null;
  // Signing in again from the auth pages would only loop back here.
  if (/^\/(login|register|forgot-password|reset-password)(?:[/?#]|$)/.test(path)) return null;
  return path;
}
