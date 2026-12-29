/**
 * Badge delegation — lending your tier to another account
 * =======================================================
 * A badge is a claim about influence, and influence can be lent. Every tier
 * carries one delegation slot per rung climbed (Crab 1, up to Megalodon 13),
 * and a slot hands your badge to another account — a second wallet, a backup,
 * or someone worth bringing up.
 *
 * Two things not obvious from the endpoints:
 *
 * **A delegation grants your own tier**, not a lesser copy of it — Crab lends
 * Crab, Megalodon lends Megalodon. Slots scale with tier, so one holder can put
 * `slots + 1` of their badge on the platform: fourteen Megalodons behind one
 * 50M stack. That is accepted rather than overlooked, because a tier claims
 * influence *commanded* rather than DHB held. If the top rung ever needs
 * protecting, the lever is the slot curve, not the granted tier.
 *
 * **A lent badge renders exactly like an earned one, everywhere.** The server
 * folds it into `badgeBalance`, which every surface already reads, so no feed
 * card or chat row has to know a badge was lent in order to draw it. The one
 * place that does is the profile, which says whose badge it is.
 *
 * Mirrors web's `src/lib/api/dehub/badges.ts` — but note the paths differ by an
 * `/api` prefix. `env.API_URL` already ends in `/api`, so endpoints here are
 * written without it, the way every other service in this app writes them.
 * Copying a path across from web verbatim produces `/api/api/…`, which 404s on
 * every call.
 */

import { apiClient } from '../libs/api.client';

export interface DelegationEntry {
  /** Lower-cased wallet address of the other party. */
  address: string;
  /** Tier name, matching the badge art in `libs/misc`. */
  tier: string;
  since: string;
}

export interface BadgeDelegationSummary {
  address: string;
  /** What the chain says this account holds, before anything lent to it. */
  ownBadgeBalance: number;
  ownTier: string | null;
  /** Tier actually rendered — earned or lent. */
  effectiveTier: string | null;
  slots: number;
  /** Slots in use, counting ones still cooling down after a revoke. */
  slotsUsed: number;
  /** Highest tier this account may hand out, or null if it may not. */
  grantableTier: string | null;
  /**
   * Every tier this account may hand out, bottom first: its own and each rung
   * beneath it. Empty when it may not lend. Older servers omit it.
   */
  grantableTiers?: string[];
  granted: DelegationEntry[];
  received: DelegationEntry | null;
  /**
   * Whether this account will accept a badge lent to it. A loan applies the
   * instant it is made, so this is the only way to say no in advance.
   */
  acceptsDelegations: boolean;
}

export interface BadgePatron {
  tier: string;
  since: string;
  grantor: {
    address: string;
    username?: string | null;
    displayName?: string | null;
    avatarImageUrl?: string | null;
  } | null;
}

/** Slots, who is wearing this account's badge, and whose badge it is wearing. */
export async function fetchMyDelegations(): Promise<BadgeDelegationSummary> {
  const response = await apiClient.fetch<{ result: BadgeDelegationSummary }>(
    '/badge/delegations',
    { method: 'GET', isAuthRequired: true },
  );
  // The profile draws from this on every visit: a short answer must not take the page down.
  return { ...response.result, granted: response.result?.granted ?? [], received: response.result?.received ?? null };
}

/**
 * Lend this account's badge to another.
 *
 * `to` is an address or a username — the server resolves either, so the input
 * can take whatever someone pastes.
 */
export async function grantDelegation(
  to: string,
  tier?: string | null,
): Promise<{ tier: string; slotsRemaining: number }> {
  // `tier` picks which unlocked badge to lend. Left out, the server lends the
  // grantor's own — so a client that never sends it behaves as before.
  const response = await apiClient.fetch<{ result: { tier: string; slotsRemaining: number } }>(
    '/badge/delegations',
    { method: 'POST', body: tier ? { to, tier } : { to }, isAuthRequired: true },
  );
  return response.result;
}

/**
 * End a delegation with the named account, whichever end of it you are.
 *
 * One call for both directions: someone wearing a badge they would rather not
 * is not stuck waiting for the grantor to notice.
 */
export async function revokeDelegation(counterparty: string): Promise<void> {
  await apiClient.fetch<{ result: unknown }>(
    `/badge/delegations/${encodeURIComponent(counterparty)}`,
    { method: 'DELETE', isAuthRequired: true },
  );
}

/**
 * Accept lent badges, or stop accepting them.
 *
 * Switching it off also ends the loan this account is wearing right now — the
 * server does that in the same call, because leaving the badge on somebody who
 * has just said they do not want it is the thing the setting exists to spare
 * them.
 */
export async function setDelegationAcceptance(
  accepts: boolean,
): Promise<{ accepts: boolean; endedWith: string | null }> {
  const response = await apiClient.fetch<{ result: { accepts: boolean; endedWith: string | null } }>(
    '/badge/delegations/acceptance',
    { method: 'PUT', body: { accepts }, isAuthRequired: true },
  );
  return response.result;
}

/** Where someone's badge comes from, for the line on the badge card (Requests 17c8bcf7). */
export interface BadgeSourceInfo {
  source: 'own' | 'team' | 'lent';
  team: { id: string; name: string; ownerAddress: string; avatarImageUrl: string | null; memberCount: number } | null;
  grantor: { address: string; username?: string | null; displayName?: string | null; avatarImageUrl?: string | null } | null;
}

export async function fetchBadgeSource(idOrAddress: string): Promise<BadgeSourceInfo | null> {
  const response = await apiClient.fetch<{ result: BadgeSourceInfo | null }>(
    `/badge/source/${encodeURIComponent(idOrAddress)}`,
    { method: 'GET', isAuthRequired: false },
  );
  return response?.result ?? null;
}

/**
 * Who lent this account its badge, for the line on their profile.
 *
 * Public, and null for the overwhelming majority of accounts — a badge is
 * usually earned.
 */
export async function fetchBadgePatron(idOrAddress: string): Promise<BadgePatron | null> {
  const response = await apiClient.fetch<{ result: BadgePatron | null }>(
    `/badge/delegations/${encodeURIComponent(idOrAddress)}`,
    { method: 'GET', isAuthRequired: false },
  );
  return response?.result ?? null;
}
