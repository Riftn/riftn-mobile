import { coinFlightPlan, coinPose, COIN_FLIGHT_BIG_FROM } from '../../libs/coin-flight';

describe('tip coin flight', () => {
  it('sends more coins and stays longer for a bigger tip', () => {
    const small = coinFlightPlan(1_000);
    const mid = coinFlightPlan(50_000);
    const big = coinFlightPlan(1_000_000);
    expect(small.coins).toBe(5);
    expect(mid.coins).toBeGreaterThan(small.coins);
    expect(big.coins).toBeGreaterThan(mid.coins);
    expect(big.coins).toBeLessThanOrEqual(16);
    expect(small.big).toBe(false);
    expect(coinFlightPlan(COIN_FLIGHT_BIG_FROM).big).toBe(true);
    expect(big.holdMs).toBeGreaterThan(small.holdMs);
  });
  it('keeps the card up until the last coin has landed', () => {
    for (const amount of [0, 1, 999, 1_000, 25_000, 100_000, 750_000, 5_000_000, NaN]) {
      const plan = coinFlightPlan(amount);
      const lastLanding = plan.leadMs + (plan.coins - 1) * plan.stepMs + plan.flightMs;
      expect(plan.holdMs).toBeGreaterThan(lastLanding);
      expect(plan.totalMs).toBeGreaterThan(plan.holdMs);
    }
  });
  it('flies each coin from the card to the streamer without leaving the picture sideways', () => {
    const from = { x: 40, y: 400 };
    const to = { x: 30, y: 38 };
    for (let i = 0; i < 16; i++) {
      const start = coinPose(i, 0, from, to);
      const end = coinPose(i, 1, from, to);
      expect(start.x).toBeCloseTo(from.x, 6);
      expect(start.y).toBeCloseTo(from.y, 6);
      expect(end.x).toBeCloseTo(to.x, 6);
      expect(end.y).toBeCloseTo(to.y, 6);
      expect(start.opacity).toBe(0);
      expect(end.opacity).toBeCloseTo(0, 6);
      for (let k = 0; k <= 100; k++) expect(coinPose(i, k / 100, from, to).x).toBeGreaterThan(0);
    }
  });
});
