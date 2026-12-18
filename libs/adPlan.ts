export interface Rate { name: string; min: number; cpmUsd: number }
export interface Plan { budget: number; tier: string; cpm: number }

export function budgetUsd(value: string) {
  return /^[1-9]\d{0,3}$/.test(value) ? Number(value) : null;
}

export function maximum(budget: number, cpm: number) {
  return Math.floor(budget * 1000 / cpm);
}

// Premium starts at Crocodile. These higher tiers can opt into support
// watches, but they are not inventory for a standard feed campaign.
export function feedRates(data: unknown, manager: Rate[]): Rate[] {
  const end = manager.findIndex(rate => rate.name === 'Crocodile');
  if (end < 1 || !Array.isArray(data)) throw new Error('Missing feed rates');
  return manager.slice(0, end).map(({ name, min }, i) => {
    const row = data[i];
    if (!row || row.name !== name || row.min !== min || !Number.isFinite(row.cpmUsd) || row.cpmUsd <= 0) {
      throw new Error('Unexpected feed rate');
    }
    return { name, min, cpmUsd: Number(row.cpmUsd) };
  });
}

export function parsePlan(raw: { budget?: unknown; audience?: unknown; cpm?: unknown }, manager: Rate[], published: Rate[] = manager): Plan | undefined {
  const budget = typeof raw.budget === 'string' ? budgetUsd(raw.budget) : null;
  const rate = feedRates(published, manager).find(row => row.name === raw.audience);
  if (!budget || !rate || String(rate.cpmUsd) !== raw.cpm || !maximum(budget, rate.cpmUsd)) return;
  return { budget, tier: rate.name, cpm: rate.cpmUsd };
}

export function planParams(plan: Plan) {
  return { budget: String(plan.budget), audience: plan.tier, cpm: String(plan.cpm) };
}

export function dailyLimit(budget: number) {
  return Math.max(1, Math.ceil(budget / 14));
}

export function campaignCpm(tiers: string[], manager: Rate[], published: Rate[]) {
  const selected = tiers.length ? manager.filter(row => tiers.includes(row.name)) : manager;
  if (!selected.length) return 0;
  return selected.reduce((total, tier) =>
    total + (published.find(row => row.name === tier.name)?.cpmUsd ?? tier.cpmUsd), 0) / selected.length;
}
