/** How long a tap waits for a slow connection to bring the session back. */
export const RECOVER_MS = 8_000;

/**
 * An account can be on screen while its session waits to be renewed, on a slow
 * or lost connection or while the server is away. That person is not signed
 * out: try again instead of sending them to the account list. Only a session
 * the server really ended, which also removes its token, asks for a sign-in.
 */
export async function recoverOrSignIn({ retry, hasSession, signIn, stillWaiting, ms = RECOVER_MS }: {
  retry: () => Promise<boolean>;
  hasSession: () => Promise<boolean>;
  signIn: () => void;
  stillWaiting: () => void;
  ms?: number;
}): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), ms); });
  const back = await Promise.race([retry().catch(() => false), slow]).finally(() => clearTimeout(timer));
  if (back) return;
  if (await hasSession().catch(() => true)) stillWaiting();
  else signIn();
}
