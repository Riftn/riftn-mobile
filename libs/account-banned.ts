/** The server's refusal for a signed-in account that is banned. */
export const ACCOUNT_BANNED_CODE = 'ACCOUNT_BANNED';

const listeners = new Set<() => void>();

/** Called when the server refuses a call because the account is banned. */
export function onAccountBanned(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function noteAccountBanned(): void {
  listeners.forEach((listener) => listener());
}
