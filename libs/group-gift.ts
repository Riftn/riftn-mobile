/**
 * A gift's line in a group chat (web src/lib/group-gift.ts). The line carries
 * the gift's id behind words anyone can read, so the chat list and pushes
 * still say what it is; the card is drawn from the gift itself.
 */
export const GROUP_GIFT_MESSAGE_TYPE = "gift";

const MARK = /\s*\[gift:([0-9a-f-]{36})\]\s*$/;

export const groupGiftLine = (words: string, id: string) => `${words} [gift:${id}]`;

export const groupGiftId = (line: { message_type?: string | null; content?: string | null }): string | null =>
  line.message_type === GROUP_GIFT_MESSAGE_TYPE ? MARK.exec(line.content ?? "")?.[1] ?? null : null;

/** The words of a line, without the gift's id. */
export const lineWords = (content: string | null | undefined): string => (content ?? "").replace(MARK, "");
