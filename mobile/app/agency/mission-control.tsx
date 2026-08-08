/**
 * Mission Control for the agency shell.
 *
 * The messages screen already speaks group chats (mission control rooms,
 * unread counts, realtime) and is member-scoped by RLS, so agencies see
 * exactly their booking rooms. Mounted here so agency users get it as a
 * pushed screen with back navigation instead of being dropped into the
 * guard tab shell.
 */

export { default } from "../(tabs)/messages";
