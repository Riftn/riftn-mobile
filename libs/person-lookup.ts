/**
 * One account lookup per tick, however many rows ask. Addresses asked for in
 * the same tick go out as one `account_info/batch` call.
 */
import { getAccountSummaries, type AccountSummary } from "../services/user.service";

export type LookedUpPerson = AccountSummary | null;

let pending = new Map<string, Array<(p: LookedUpPerson) => void>>();
let scheduled = false;

async function flush() {
  scheduled = false;
  const batch = pending;
  pending = new Map();
  const found = new Map<string, AccountSummary>();
  try {
    const summaries = await getAccountSummaries([...batch.keys()]);
    for (const s of summaries) if (s?.address) found.set(s.address.toLowerCase(), s);
  } catch {
    // A failed lookup resolves every row as unknown; the screen keeps its fallback word.
  }
  for (const [address, waiters] of batch) {
    const person = found.get(address) ?? null;
    for (const resolve of waiters) resolve(person);
  }
}

/** The account for `address`, or null when no Riftn account has it. */
export function lookupPerson(address: string): Promise<LookedUpPerson> {
  const key = address.toLowerCase();
  return new Promise((resolve) => {
    const waiters = pending.get(key) ?? [];
    waiters.push(resolve);
    pending.set(key, waiters);
    if (!scheduled) {
      scheduled = true;
      setTimeout(flush, 0);
    }
  });
}
