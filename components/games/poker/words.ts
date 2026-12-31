import type { TFunction } from 'i18next';
import type { HandName, PokerGame } from '../../../libs/poker/cards';
import type { PokerSeatView, PokerSticker } from '../../../services/poker.service';
import { formatCount } from '../../../libs/format-count';

/** Chips to bet with are exact; from a million up they read short. */
export const chips = (n: number) => (n >= 1_000_000 ? formatCount(n) : String(n).replace(/\B(?=(\d{3})+$)/g, ','));

export const gameName = (t: TFunction, game: PokerGame) =>
  game === 'omaha' ? t('games.poker.omaha') : t('games.poker.holdem');
export const blindsText = (small: number, big: number) => `${chips(small)} / ${chips(big)}`;

export const STICKERS: PokerSticker[] = ['won', 'bust', 'takeThat', 'bigMoney'];
export const stickerText = (t: TFunction, id: string) => ({
  won: t('games.poker.sticker.won'),
  bust: t('games.poker.sticker.bust'),
  takeThat: t('games.poker.sticker.takeThat'),
  bigMoney: t('games.poker.sticker.bigMoney'),
})[id as PokerSticker] ?? '';

export const handText = (t: TFunction, name: HandName) => ({
  high: t('games.poker.hand.high'),
  pair: t('games.poker.hand.pair'),
  twoPair: t('games.poker.hand.twoPair'),
  trips: t('games.poker.hand.trips'),
  straight: t('games.poker.hand.straight'),
  flush: t('games.poker.hand.flush'),
  fullHouse: t('games.poker.hand.fullHouse'),
  quads: t('games.poker.hand.quads'),
  straightFlush: t('games.poker.hand.straightFlush'),
  royal: t('games.poker.hand.royal'),
})[name];

/** What stands under a player's name: what they just did, or their chips. */
export function seatLine(t: TFunction, seat: PokerSeatView, stack: number): string {
  if (seat.place) return t('games.poker.place', { n: seat.place });
  if (seat.folded) return t('games.poker.folded');
  if (seat.allIn && !stack) return t('games.poker.allIn');
  if (seat.away) return t('games.poker.away');
  return chips(stack);
}
