import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { bestHand } from '../../libs/poker/cards';
import { checkHand, dealOrder, sealDeck } from '../../libs/poker/fair';

const hex = (text: string) => bytesToHex(sha256(utf8ToBytes(text)));
let turn = 0;
const deck = sealDeck(hex, (bytes) => hex(`test ${turn++}`).slice(0, bytes * 2));
const numbers = [{ seat: 0, number: 'a'.repeat(32) }, { seat: 3, number: 'b'.repeat(32) }];
const order = dealOrder(hex, deck.root, numbers);
const open = [0, 1, 2].map((slot) => ({ slot, place: order[slot], card: deck.cards[order[slot]], secret: deck.secrets[order[slot]] }));
const proof = { root: deck.root, seals: deck.seals, numbers, open };

it('passes an honest shuffle with your own number in it', () => {
  expect(checkHand(hex, proof, { root: deck.root, number: 'a'.repeat(32) })).toEqual({ sealed: true, dealt: true, cards: true, seen: true, mine: true });
});

it('catches a swapped card, another deck and a dropped number', () => {
  const swapped = [{ ...open[0], card: (open[0].card + 1) % 52 }, ...open.slice(1)];
  expect(checkHand(hex, { ...proof, open: swapped }).cards).toBe(false);
  expect(checkHand(hex, proof, { root: hex('other'), number: 'c'.repeat(32) })).toMatchObject({ seen: false, mine: false });
});

it('uses exactly two of your own cards in Omaha', () => {
  const spades = [0, 2, 5, 7, 9];
  expect(bestHand('holdem', [spades[0], 20], spades.slice(1))?.name).toBe('flush');
  expect(bestHand('omaha', [spades[0], 20, 34, 48], spades.slice(1))?.name).not.toBe('flush');
});
