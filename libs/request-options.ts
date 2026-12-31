/**
 * Build board "Options": requests where @assistant offered lettered choices
 * and nobody has answered yet. A reply from anyone but the assistant takes the
 * request off the list, and so does shipping it or ruling it out.
 * Shared word for word with the website (web: src/lib/request-options.ts).
 */
export const ASSISTANT_WALLET = '0xea0fe14398b96f3ae97f222a6cf0f933c1ccf61c';

export interface OptionComment {
  wallet_address: string;
  content: string | null;
  created_at: string;
}

const lettered = (letter: string) => new RegExp(`(^|[\\s(])${letter}\\s?[).:]\\s`);
const HAS_A = lettered('A');
const HAS_B = lettered('B');

/** True for a reply that lists at least an A and a B to choose from. */
export function offersOptions(content: string | null | undefined): boolean {
  return !!content && HAS_A.test(content) && HAS_B.test(content);
}

/** When the unanswered options were posted, or null when nothing is waiting. */
export function waitingOptionsSince(comments: readonly OptionComment[]): string | null {
  let offered: string | null = null;
  const ordered = [...comments].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  for (const comment of ordered) {
    if (comment.wallet_address.toLowerCase() !== ASSISTANT_WALLET) offered = null;
    else if (offersOptions(comment.content)) offered = comment.created_at;
  }
  return offered;
}
