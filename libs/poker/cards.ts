/**
 * Riftn Poker, part 1 of 3: cards and hands.
 *
 * MIT License. Copyright (c) 2026 Riftn.
 * The same file runs on the Riftn server, in the web app and in the phone app.
 *
 * A card is a number from 0 to 51: `rank + 13 * suit`, with rank 0 a two and
 * rank 12 an ace, and suits in the order spades, hearts, diamonds, clubs.
 */
export type PokerGame = 'holdem' | 'omaha';

export const HOLE_CARDS: Record<PokerGame, number> = { holdem: 2, omaha: 4 };
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const;
export const SUITS = ['s', 'h', 'd', 'c'] as const;

export const rankOf = (card: number) => card % 13;
export const suitOf = (card: number) => Math.floor(card / 13);

/** From worst to best. The position in this list is the first thing two hands are compared by. */
export const HANDS = [
  'high', 'pair', 'twoPair', 'trips', 'straight', 'flush', 'fullHouse', 'quads', 'straightFlush', 'royal',
] as const;
export type HandName = typeof HANDS[number];

export interface Best { score: number; name: HandName; cards: number[] }

/** Five cards to one number. A bigger number is a better hand, equal numbers split the pot. */
export function score5(cards: readonly number[]): number {
  const ranks = cards.map(rankOf).sort((a, b) => b - a);
  const flush = cards.every(card => suitOf(card) === suitOf(cards[0]));
  const counts = new Map<number, number>();
  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1);
  const groups = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const distinct = groups.length === 5;
  const wheel = distinct && ranks[0] === 12 && ranks[1] === 3;
  const straight = distinct && (ranks[0] - ranks[4] === 4 || wheel);
  let kind: number;
  if (straight && flush) kind = !wheel && ranks[0] === 12 ? 9 : 8;
  else if (groups[0][1] === 4) kind = 7;
  else if (groups[0][1] === 3 && groups[1][1] === 2) kind = 6;
  else if (flush) kind = 5;
  else if (straight) kind = 4;
  else if (groups[0][1] === 3) kind = 3;
  else if (groups[0][1] === 2 && groups[1][1] === 2) kind = 2;
  else if (groups[0][1] === 2) kind = 1;
  else kind = 0;
  // In A-2-3-4-5 the ace is the lowest card.
  const order = wheel ? [3, 2, 1, 0, 0] : groups.map(([rank]) => rank);
  let score = kind;
  for (let i = 0; i < 5; i++) score = score * 13 + (order[i] ?? 0);
  return score;
}

function choose(cards: readonly number[], size: number): number[][] {
  if (size === 0) return [[]];
  return cards.flatMap((card, i) => choose(cards.slice(i + 1), size - 1).map(rest => [card, ...rest]));
}

/**
 * The best five cards. Hold'em uses any five of the seven. Omaha always uses
 * exactly two of your own and three from the table. Null before the flop.
 */
export function bestHand(game: PokerGame, hole: readonly number[], board: readonly number[]): Best | null {
  if (board.length < 3) return null;
  const hands = game === 'omaha'
    ? choose(hole, 2).flatMap(own => choose(board, 3).map(table => [...own, ...table]))
    : choose([...hole, ...board], 5);
  let best: Best | null = null;
  for (const cards of hands) {
    const score = score5(cards);
    if (!best || score > best.score) best = { score, name: HANDS[Math.floor(score / 13 ** 5)], cards };
  }
  return best;
}
