import { shelfJackpot } from '../../libs/jackpot-shelf';

const drawAt = '2026-12-24T23:00:00.000Z';
const at = Date.parse(drawAt);
const winner = { address: '0x1', username: 'ann' };

it('follows the jackpot from the countdown to the winner, then steps aside', () => {
  expect(shelfJackpot({ status: 'open', drawAt }, 49, undefined, at - 1000)).toMatchObject({ phase: 'open', prize: 49_000, players: 49 });
  expect(shelfJackpot({ status: 'open', drawAt }, 49, undefined, at + 1000)?.phase).toBe('drawing');
  expect(shelfJackpot({ status: 'locked', drawAt }, 49, undefined, at + 30_000)?.phase).toBe('drawing');
  const paid = { status: 'paid' as const, drawAt, prize: '50000', winnerIndex: 3 };
  expect(shelfJackpot(paid, 50, winner, at + 90_000)).toMatchObject({ phase: 'won', prize: 50_000, winner });
  expect(shelfJackpot(paid, 50, winner, at + 25 * 3_600_000)).toBeNull();
  for (const status of ['closed', 'cancelled', 'refunded'] as const) {
    expect(shelfJackpot({ status, drawAt }, 49, undefined, at - 1000)).toBeNull();
  }
});
