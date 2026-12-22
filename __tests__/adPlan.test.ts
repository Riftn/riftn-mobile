import { campaignCpm, dailyLimit, feedRates, maximum, parsePlan, planParams } from '../libs/adPlan';

const rates = [
  { name: 'none', min: 0, cpmUsd: 10 },
  { name: 'Ghost Lobster', min: 25000, cpmUsd: 180 },
  { name: 'Crocodile', min: 1000000, cpmUsd: 2000 },
];
describe('feed planner', () => {
  it('uses the published price and rounds down', () => {
    const [guest, badge] = feedRates(rates, rates);
    expect(maximum(100, guest.cpmUsd)).toBe(10000);
    expect(maximum(100, badge.cpmUsd)).toBe(555);
    expect(feedRates([{...guest, cpmUsd: 12}, badge], rates)[0].cpmUsd).toBe(12);
    expect(() => feedRates([guest], rates)).toThrow();
  });
  it('uses updated prices for both the handoff and campaign form', () => {
    const live = feedRates([{ ...rates[0], cpmUsd: 12 }, rates[1]], rates);
    const plan = { budget: 120, tier: 'none', cpm: 12 };
    expect(parsePlan(planParams(plan), rates, live)).toEqual(plan);
    expect(parsePlan(planParams({ ...plan, cpm: 10 }), rates, live)).toBeUndefined();
    expect(campaignCpm(['none'], rates, live)).toBe(12);
    expect(campaignCpm(['none', 'Ghost Lobster'], rates, live)).toBe(96);
  });
  it('keeps No Badge explicit and transfers multiword tiers', () => {
    for (const rate of rates.slice(0, 2)) {
      const plan = { budget: 123, tier: rate.name, cpm: rate.cpmUsd };
      expect(parsePlan(planParams(plan), rates)).toEqual(plan);
    }
    expect(dailyLimit(1)).toBe(1);
    expect(dailyLimit(100)).toBe(8);
  });
  it('rejects stale prices, Premium tiers and invalid budgets', () => {
    const params = { budget: '100', audience: 'none', cpm: '10' };
    for (const budget of ['0','10000','-5','1.1','1e3','']) {
      expect(parsePlan({ ...params, budget }, rates)).toBeUndefined();
    }
    expect(parsePlan({ ...params, cpm:'1' }, rates)).toBeUndefined();
    expect(parsePlan({ ...params, audience:'Crocodile', cpm:'2000' }, rates)).toBeUndefined();
    expect(parsePlan({ ...params, audience:'missing' }, rates)).toBeUndefined();
  });
});
