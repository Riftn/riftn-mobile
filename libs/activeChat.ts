/** Suppress a foreground push only for the reader already viewing that chat. */
let openChat: { id: string; account: string } | null = null;

export function setOpenConversation(id: string | null | undefined, account?: string): void {
  openChat = id ? { id: String(id), account: account?.toLowerCase() ?? '' } : null;
}

/** A late blur from a previous account or conversation must not clear the current one. */
export function clearOpenConversation(id: string | null | undefined, account?: string): void {
  if (isConversationOpen(id, account)) openChat = null;
}

export function isConversationOpen(id: string | null | undefined, recipient?: string): boolean {
  if (!id || !openChat || openChat.id !== String(id)) return false;
  // Older pushes did not carry the recipient.
  return !recipient || openChat.account === recipient.toLowerCase();
}
