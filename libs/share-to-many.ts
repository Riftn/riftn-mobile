/**
 * One thing sent to several picked chats at once (the Share sheet, same as web). Every
 * person gets it in their own chat, and a group gets it as a normal line.
 *
 * What goes out is a list of parts (a line of words, a batch of photos, one
 * file). `done` remembers how far each chat got, so sending again after a
 * failure carries on from there and nobody gets the same thing twice.
 */
export type ShareOutcome = "sent" | "paid" | "failed";

/** Thrown when a chat turns out to cost tokens: that is paid for inside the chat. */
export class PaidChatError extends Error {}

/** How many chats are written to at the same time. */
const AT_ONCE = 3;

export async function shareToMany<Target, Part>(
  targets: { key: string; to: Target }[],
  parts: Part[],
  done: Map<string, number>,
  send: (to: Target, part: Part, index: number) => Promise<void>,
): Promise<Map<string, ShareOutcome>> {
  const outcomes = new Map<string, ShareOutcome>();
  const queue = [...targets];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { key, to } = next;
      try {
        for (let i = done.get(key) ?? 0; i < parts.length; i++) {
          await send(to, parts[i], i);
          done.set(key, i + 1);
        }
        outcomes.set(key, "sent");
      } catch (error) {
        if (!(error instanceof PaidChatError)) console.error("[share] not sent:", error);
        outcomes.set(key, error instanceof PaidChatError ? "paid" : "failed");
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, queue.length) }, worker));
  return outcomes;
}
