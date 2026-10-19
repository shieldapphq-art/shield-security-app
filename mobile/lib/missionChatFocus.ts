/**
 * Mission Control deep-open helpers.
 *
 * Expo tab routes often ignore a second push of `/(tabs)/messages?chatId=…`
 * when Messages is already focused, so banners/toasts set a pending chat id
 * and the Messages screen consumes it to call selectChat.
 */

type Listener = () => void;

let focusedChatId: string | null = null;
let pendingOpenChatId: string | null = null;
const pendingListeners = new Set<Listener>();

export function setFocusedMissionChat(chatId: string | null): void {
  focusedChatId = chatId;
}

export function getFocusedMissionChat(): string | null {
  return focusedChatId;
}

/** Ask Mission Control to open this chat as soon as the screen can. */
export function requestOpenMissionChat(chatId: string): void {
  if (!chatId) return;
  pendingOpenChatId = chatId;
  pendingListeners.forEach((l) => l());
}

export function peekPendingOpenMissionChat(): string | null {
  return pendingOpenChatId;
}

export function consumePendingOpenMissionChat(): string | null {
  const id = pendingOpenChatId;
  pendingOpenChatId = null;
  return id;
}

export function clearPendingOpenMissionChat(): void {
  pendingOpenChatId = null;
}

export function subscribePendingOpenMissionChat(listener: Listener): () => void {
  pendingListeners.add(listener);
  return () => {
    pendingListeners.delete(listener);
  };
}
