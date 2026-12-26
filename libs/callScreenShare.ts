/**
 * Screen share in a call (1:1 or group). The sharer's screen joins the call's room as a
 * second Agora user whose uid is the sharer's wallet with the top bit set
 * (same rule as the website, src/lib/calls/screen-share.ts), so a screen is
 * told apart from a person without any extra signalling.
 */
export function callScreenUid(wallet: string): number {
  const base = (parseInt(wallet.toLowerCase().slice(2, 10), 16) >>> 1) || 1;
  return (base | 0x80000000) >>> 0;
}

/** Is this Agora uid the screen of the given wallet? */
export function isCallScreenUid(uid: unknown, wallet: string | null | undefined): boolean {
  if (!wallet) return false;
  return (Number(uid) >>> 0) === callScreenUid(wallet);
}

/** Is this Agora uid somebody's shared screen (top bit set), whoever's it is? */
export function isScreenUid(uid: unknown): boolean {
  return ((Number(uid) >>> 0) & 0x80000000) !== 0;
}

/** The person uid (group rooms) under a screen uid: the same wallet without the top bit. */
export function screenOwnerUid(uid: unknown): number {
  return (Number(uid) >>> 0) & 0x7fffffff;
}
