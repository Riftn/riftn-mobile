/**
 * Several accounts can be signed in on one phone. Each of them registers this
 * phone's push token under its own address, so alerts arrive for all of them
 * (each one starting with its @handle), and a tap opens the alert as that
 * account. A mute in the account switcher keeps one account quiet here.
 *
 * The server is told which accounts are still on the phone with every
 * registration, so a removed account stops reaching it.
 */
import { useSyncExternalStore } from 'react';
import { storage } from '../../libs/storage';
import { AUTH_TOKEN_KEY, TOKEN_EXPIRES_AT_KEY } from '../../libs/auth.utils';
import type { StoredProfile } from '../../libs/profiles';

const MUTED_KEY = 'push:muted-accounts';

const listeners = new Set<() => void>();
let mutedCopy: string[] | null = null;

function readMuted(): string[] {
  if (mutedCopy) return mutedCopy;
  try {
    const parsed = JSON.parse(storage.getString(MUTED_KEY) || '[]');
    mutedCopy = Array.isArray(parsed) ? parsed.filter((a): a is string => typeof a === 'string') : [];
  } catch {
    mutedCopy = [];
  }
  return mutedCopy;
}

export function getMutedAccounts(): string[] {
  return readMuted();
}

export function isAccountMuted(address: string | null | undefined): boolean {
  return !!address && readMuted().includes(address.toLowerCase());
}

export function setAccountMuted(address: string, muted: boolean): void {
  const target = address.toLowerCase();
  const next = readMuted().filter((a) => a !== target);
  if (muted) next.push(target);
  mutedCopy = next;
  storage.set(MUTED_KEY, JSON.stringify(next));
  for (const listener of listeners) listener();
}

export function subscribeMutedAccounts(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

/** True when this phone stays quiet for the account. */
export function useAccountMuted(address: string | null | undefined): boolean {
  return useSyncExternalStore(
    subscribeMutedAccounts,
    () => isAccountMuted(address),
    () => false,
  );
}

/** Accounts this phone can still open: own sign-ins with a saved session. */
export function deviceAccountAddresses(profiles: StoredProfile[], current: string | null | undefined): string[] {
  const out = new Set<string>();
  if (current) out.add(current.toLowerCase());
  for (const profile of profiles) {
    if (profile.team || !profile.session || !profile.address) continue;
    out.add(profile.address.toLowerCase());
  }
  return [...out].sort();
}

/**
 * A saved account's sign-in token, while it is still good for a minute. Its
 * refresh token is never used here: refreshing rotates it, and the saved copy
 * would stop working. An expired account is registered the next time it is
 * switched to.
 */
export function usableSavedToken(profile: StoredProfile, now = Date.now()): string | null {
  const tokens = profile.session?.tokens;
  const token = tokens?.[AUTH_TOKEN_KEY];
  const expiresAt = Number(tokens?.[TOKEN_EXPIRES_AT_KEY]);
  if (!token || !Number.isFinite(expiresAt) || expiresAt < now + 60_000) return null;
  return token;
}

/** Every account this phone stays quiet for, as a live list. */
export function useMutedAccounts(): string[] {
  return useSyncExternalStore(subscribeMutedAccounts, getMutedAccounts, () => EMPTY);
}

const EMPTY: string[] = [];
