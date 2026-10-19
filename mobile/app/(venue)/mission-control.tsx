/**
 * Mission Control for the venue shell.
 *
 * The messages screen already speaks group chats (mission control rooms,
 * unread counts, realtime) and is member-scoped by RLS, so venues see exactly
 * their booking rooms — chat with the security team on the door. Mounted here
 * so venue users get it as a tab instead of being dropped into the guard shell.
 */

export { default } from "../(tabs)/messages";
