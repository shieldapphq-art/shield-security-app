/**
 * The roles a shift can be posted for, and the one spelling of each.
 *
 * Roles are stored as the id (`door_supervisor`), which is what pricing keys
 * off and what most rows already use. Anything a person reads goes through
 * `roleLabel`, so nobody is ever shown "door_supervisor" on a card.
 *
 * Keep in sync with `src/lib/roles.ts`.
 */

export const SECURITY_ROLES = [
  { id: "door_supervisor", label: "Door Supervisor", icon: "🚪", defaultRate: 18 },
  { id: "security_guard", label: "Security Guard", icon: "🛡️", defaultRate: 16 },
  { id: "cctv_operator", label: "CCTV Operator", icon: "📹", defaultRate: 17 },
] as const;

export type SecurityRoleId = (typeof SECURITY_ROLES)[number]["id"];

/**
 * Spellings that have reached the database over time, from free-text role
 * boxes and older signup flows. Each maps to the role it actually meant.
 */
const ROLE_ALIASES: Record<string, SecurityRoleId> = {
  "door supervisor": "door_supervisor",
  "door supervision": "door_supervisor",
  "door security": "door_supervisor",
  "door staff": "door_supervisor",
  "door team": "door_supervisor",
  doorman: "door_supervisor",
  bouncer: "door_supervisor",

  "security guard": "security_guard",
  "security officer": "security_guard",
  "floor security": "security_guard",
  "static guard": "security_guard",
  "event security": "security_guard",
  "retail security": "security_guard",
  "corporate security": "security_guard",
  "vip security": "security_guard",
  guard: "security_guard",

  cctv: "cctv_operator",
  "cctv operator": "cctv_operator",
  "cctv operation": "cctv_operator",
  "cctv monitoring": "cctv_operator",
};

/** The canonical id for any spelling, or null if it is not one of our roles. */
export function normaliseRole(value: string | null | undefined): SecurityRoleId | null {
  const key = (value ?? "").trim().toLowerCase().replace(/_/g, " ");
  if (!key) return null;
  return ROLE_ALIASES[key] ?? null;
}

/**
 * What to show a person. Unrecognised values are title-cased rather than
 * dropped, so a one-off role an agency typed still reads properly.
 */
export function roleLabel(value: string | null | undefined): string {
  const id = normaliseRole(value);
  if (id) return SECURITY_ROLES.find((r) => r.id === id)!.label;

  const raw = (value ?? "").trim();
  if (!raw) return "Security";
  return raw
    .replace(/_/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
