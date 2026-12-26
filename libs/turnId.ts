let seq = 0;

/** A turn's own id, with when it was made in it: a wait that outlives the app still knows how long it has been. */
export const newTurnId = (): string => `t-${Date.now()}-${(seq += 1)}`;

export function turnStartedAt(id: string | undefined): number | null {
  const at = Number(/^t-(\d{12,})-/.exec(id ?? '')?.[1]);
  return at > 0 ? at : null;
}
