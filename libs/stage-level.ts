/**
 * Live voice level of the stage you are in, 0-1.
 *
 * Kept outside React state on purpose: Agora reports it several times a
 * second, and only the moving lines around the speaker read it (on the UI
 * thread), so nothing else in the app re-renders on it.
 *
 * @module libs/stage-level
 */

let level = 0;
const subscribers = new Set<(value: number) => void>();

export function setStageLevel(value: number): void {
  const next = Math.max(0, Math.min(1, value || 0));
  if (next === level) return;
  level = next;
  subscribers.forEach(cb => cb(next));
}

export function getStageLevel(): number {
  return level;
}

export function subscribeStageLevel(cb: (value: number) => void): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}
