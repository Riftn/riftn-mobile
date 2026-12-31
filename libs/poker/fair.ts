/**
 * Riftn Poker, part 2 of 3: a shuffle anyone at the table can check.
 *
 * MIT License. Copyright (c) 2026 Riftn.
 *
 * 1. Before a hand the server shuffles 52 cards and seals each one in place:
 *    seal = sha256(secret : place : card). The seal of all 52 together (the
 *    root) is shown to the table. From then on no card can be swapped.
 * 2. Only then does every player's device send a random number of its own.
 * 3. Those numbers decide which place each card is dealt from (`dealOrder`).
 *    The server sealed the cards without knowing them, so it cannot steer a
 *    card to anybody, and no player can either.
 * 4. When a card is shown, its secret is shown with it. Anyone can work out
 *    the seal again and see that it is the card that was sealed.
 *
 * Folded cards stay secret: their secrets are only ever given to their owner.
 *
 * `sha256` takes a string and gives lowercase hex. It is passed in so this file
 * needs nothing else.
 */
export type Sha256 = (text: string) => string;

export interface SealedDeck {
  /** cards[place] */
  cards: number[];
  /** secrets[place], 32 random bytes as hex */
  secrets: string[];
  seals: string[];
  root: string;
}
export interface SeatNumber { seat: number; number: string }
/** A dealt card with everything needed to check it. `slot` counts cards in the order they were dealt. */
export interface OpenCard { slot: number; place: number; card: number; secret: string }

export const NUMBER_PATTERN = /^[0-9a-f]{32}$/;

export const sealOf = (sha256: Sha256, secret: string, place: number, card: number) => sha256(`${secret}:${place}:${card}`);
export const rootOf = (sha256: Sha256, seals: readonly string[]) => sha256(seals.join(''));

/** Puts 0 to 51 in an order decided only by `next`, which gives random whole numbers below 2^32. */
function shuffled(next: () => number): number[] {
  const list = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const size = i + 1, limit = Math.floor(2 ** 32 / size) * size;
    let value = next();
    // Without this the first few cards would come up a hair more often.
    while (value >= limit) value = next();
    const j = value % size;
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** `randomHex(bytes)` must come from a cryptographic source. */
export function sealDeck(sha256: Sha256, randomHex: (bytes: number) => string): SealedDeck {
  const cards = shuffled(() => parseInt(randomHex(4), 16));
  const secrets = cards.map(() => randomHex(32));
  const seals = cards.map((card, place) => sealOf(sha256, secrets[place], place, card));
  return { cards, secrets, seals, root: rootOf(sha256, seals) };
}

/** The places cards are dealt from, first card first. */
export function dealOrder(sha256: Sha256, root: string, numbers: readonly SeatNumber[]): number[] {
  const seed = [root, ...[...numbers].sort((a, b) => a.seat - b.seat).map(({ seat, number }) => `${seat}=${number}`)].join('|');
  let block = 0, words: number[] = [];
  return shuffled(() => {
    if (!words.length) words = (sha256(`${seed}|${block++}`).match(/.{8}/g) ?? []).map(word => parseInt(word, 16));
    return words.shift()!;
  });
}

export interface Proof { root: string; seals: string[]; numbers: SeatNumber[]; open: OpenCard[] }
export interface Checked { sealed: boolean; dealt: boolean; cards: boolean; seen: boolean | null; mine: boolean | null }

/**
 * Checks a hand. `seen` is whether this is the root your device was shown
 * before it sent its number, `mine` whether that number was used. Both are
 * null when your device was not playing.
 */
export function checkHand(sha256: Sha256, proof: Proof, own?: { root: string; number: string } | null): Checked {
  const order = dealOrder(sha256, proof.root, proof.numbers);
  return {
    sealed: proof.seals.length === 52 && rootOf(sha256, proof.seals) === proof.root,
    dealt: proof.open.every(({ slot, place }) => order[slot] === place),
    cards: proof.open.every(({ secret, place, card }) => sealOf(sha256, secret, place, card) === proof.seals[place])
      && new Set(proof.open.map(({ card }) => card)).size === proof.open.length,
    seen: own ? own.root === proof.root : null,
    mine: own ? proof.numbers.some(({ number }) => number === own.number) : null,
  };
}
