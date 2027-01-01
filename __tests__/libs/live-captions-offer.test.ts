import { readOffer } from '../../libs/live-captions';

it('reads the price and the time left', () => {
  expect(readOffer({ ok: true, leftSec: 90, price: { tokens: 400, minutes: 30 }, on: true }))
    .toEqual({ leftSec: 90, price: { tokens: 400, minutes: 30 }, on: true, busy: false });
});

it('offers nothing without a price or on a live that has no subtitles', () => {
  expect(readOffer({ ok: true })).toBeNull();
  expect(readOffer({ ok: false, price: { tokens: 400, minutes: 30 } })).toBeNull();
  expect(readOffer(undefined)).toBeNull();
});
