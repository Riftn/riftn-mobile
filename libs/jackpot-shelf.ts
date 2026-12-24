/**
 * The Christmas Jackpot as the activity bar sees it: the prize, the draw time
 * and, for a day after the draw, who won. Same as web src/lib/jackpot-shelf.ts.
 */
import type { JackpotPerson, JackpotProof } from './jackpot';

export const JACKPOT_PATH = '/christmasjackpot';
export const JACKPOT_KEY = 'jackpot:xmas-2026';
export const JACKPOT_FACE = 'https://riftn.com/jackpot/face-v2.webp';
/** Everyone pays the same, so the pot is this times the players. */
const ENTRY = 1000;
const DAY = 86_400_000;
/** The bar stops asking once the result has had its day. */
export const LAST_ASK = Date.parse('2026-12-27T00:00:00Z');

export interface ShelfJackpot {
  phase: 'open' | 'drawing' | 'won';
  prize: number;
  players: number;
  drawAt: string;
  winner?: JackpotPerson;
}

export type ShelfProof = Pick<JackpotProof, 'status' | 'drawAt' | 'prize' | 'winnerIndex'>;

export function shelfJackpot(proof: ShelfProof, total: number, winner: JackpotPerson | undefined, now: number): ShelfJackpot | null {
  const at = Date.parse(proof.drawAt);
  if (!Number.isFinite(at)) return null;
  const base = { prize: Number(proof.prize) || total * ENTRY, players: total, drawAt: proof.drawAt };
  switch (proof.status) {
    case 'open': return { ...base, phase: at > now ? 'open' : 'drawing' };
    case 'locked': return { ...base, phase: 'drawing' };
    case 'drawn': case 'paid': return winner && now < at + DAY ? { ...base, phase: 'won', winner } : null;
    default: return null;
  }
}
