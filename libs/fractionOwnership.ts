type Holder = { address: string; balance: number };

export function fractionOwnership(rows: readonly Holder[], supply: number) {
  const holders: (Holder & { percentage: number })[] = [];
  let total = 0;
  let tenths = 0;
  for (const { address, balance } of rows) {
    if (!address || balance === 0) continue;
    total += balance;
    // Inconsistent reads cannot tell us which holder's balance is wrong.
    if (!Number.isSafeInteger(balance) || balance < 0 || !Number.isSafeInteger(supply) || total > supply) {
      return { holders: [], coverage: 0 };
    }
    // Round the running total so individual shares cannot round up past 100%.
    const next = Math.round((total * 1000) / supply);
    holders.push({ address, balance, percentage: (next - tenths) / 10 });
    tenths = next;
  }
  return { holders, coverage: tenths / 10 };
}

export function compareFractionOwners(a: Holder & { name: string }, b: Holder & { name: string }) {
  return b.balance - a.balance ||
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) ||
    a.address.localeCompare(b.address);
}

// Size each segment against the edition, leaving unreported supply uncolored.
export function fractionDistribution<T extends Holder & { name: string }>(owners: readonly T[], supply: number) {
  return [...owners].sort(compareFractionOwners).map((owner, index) => ({
    ...owner,
    width: `${(owner.balance * 100) / supply}%` as const,
    // Step around the color wheel by the golden angle to separate neighboring owners.
    color: `hsl(${Math.round((194 + index * 137.508) % 360)}, 76%, 64%)`,
  }));
}
