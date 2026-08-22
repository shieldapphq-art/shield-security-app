/**
 * Admin access check.
 *
 * A user is treated as an admin if their profile role is 'admin' OR their email
 * is in the ADMIN_EMAILS allowlist (comma-separated). The allowlist lets a
 * founder/superadmin reach the ops consoles without giving up their primary
 * role (e.g. a venue owner who also runs the platform), since a profile only
 * carries a single role.
 */

export function emailIsAllowlistedAdmin(email?: string | null): boolean {
  if (!email) return false;
  const list = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

export function isAdmin(
  role: string | null | undefined,
  email: string | null | undefined,
): boolean {
  return role === "admin" || emailIsAllowlistedAdmin(email);
}
