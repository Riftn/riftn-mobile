import { newAppTokenKey, tipWithAppTokens } from "../services/app-tokens.service";

/**
 * Paying the other person in a private chat from the in-app balance: a tip, a
 * paid message, or opening a locked photo. The receipt goes to the chat API
 * wherever a transaction hash used to. Mirrors web src/lib/chat-token-pay.ts.
 *
 * `ref` names the one thing being bought. Until `settleChatPayment(ref)`, a
 * second try with the same ref finishes the same payment instead of making
 * another: the request key is reused while the outcome is unknown, and the
 * receipt is reused once paid.
 */
const open = new Map<string, { key: string; receipt?: string; balance?: string }>();

const amountText = (amount: number) => amount.toFixed(6).replace(/\.?0+$/, "");

/** Whether the server itself turned the request down, so nothing was taken. */
export function refusedByServer(err: unknown): boolean {
  const status = Number((err as { status?: number } | null)?.status);
  return status >= 400 && status < 500;
}

export async function payInChat(input: { ref: string; to: string; amount: number }): Promise<{ receipt: string; balance?: string }> {
  const held = open.get(input.ref) ?? { key: newAppTokenKey() };
  open.set(input.ref, held);
  if (held.receipt) return { receipt: held.receipt, balance: held.balance };
  try {
    const paid = await tipWithAppTokens({ to: input.to, amount: amountText(input.amount), key: held.key });
    held.receipt = paid.receipt;
    held.balance = paid.balance;
    return { receipt: paid.receipt, balance: paid.balance };
  } catch (err) {
    if (refusedByServer(err)) open.delete(input.ref);
    throw err;
  }
}

/** The thing was delivered (or can't be): the next payment is a new one. */
export function settleChatPayment(ref: string) {
  open.delete(ref);
}
