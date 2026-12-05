import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import * as Linking from 'expo-linking';
import { AppState, Platform } from 'react-native';
import { normalizeSubReferral, referralFromUrl, type ReferralTouch } from './affiliate-subref';
import { supabase } from '../services/supabase';
import { withWalletHeader } from './supabase-wallet-client';
import { ensureWalletSession } from './wallet-session';

const KEY = 'dehub-affiliate-first-touch';
const INSTALL_REFERRER_READ_KEY = 'dehub-install-referrer-read';
const TTL = 90 * 86400_000;
let writes: Promise<unknown> = Promise.resolve();
const attributed = new Set<string>();

async function readTouch(): Promise<(ReferralTouch & { expiresAt: number }) | null> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return null;
  try {
    const touch = JSON.parse(raw);
    const liveShare = typeof touch.liveCode === 'string';
    const code = liveShare ? touch.liveCode : touch.code;
    if (typeof code !== 'string' || !/^[A-Z0-9_-]{3,40}$/.test(code) || !(touch.expiresAt > Date.now())) return null;
    return {
      code,
      subId: liveShare ? null : normalizeSubReferral(touch.subId),
      expiresAt: touch.expiresAt,
      liveShare: liveShare ? true : undefined,
    };
  } catch { return null; }
}

export function captureAffiliateUrl(url: string): Promise<void> {
  const touch = referralFromUrl(url);
  if (!touch) return Promise.resolve();
  const expiresAt = Date.now() + TTL;
  // Older bundles on a rolled-back OTA must not treat a live touch as a
  // regular invite and credit a returning account.
  const stored = touch.liveShare ? { liveCode: touch.code, expiresAt } : { ...touch, expiresAt };
  const next = writes.catch(() => undefined).then(async () => {
    if (await readTouch()) return;
    await AsyncStorage.setItem(KEY, JSON.stringify(stored));
  });
  writes = next;
  return next;
}

/**
 * Play Store links shared with `&referrer=ref%3DCODE` hand that query to the
 * app once installed. Read it a single time: Play keeps returning the same
 * value for the life of the install, which would revive an expired touch.
 */
export async function captureInstallReferrer(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (await AsyncStorage.getItem(INSTALL_REFERRER_READ_KEY)) return;
  const referrer = await Application.getInstallReferrerAsync();
  if (referrer) await captureAffiliateUrl(`https://riftn.com/?${referrer.replace(/^[?&]+/, '')}`);
  // A failed first-touch write must leave the Play referrer retryable.
  await AsyncStorage.setItem(INSTALL_REFERRER_READ_KEY, '1');
}

export async function attributePendingReferral(wallet: string, accountCreatedAt?: string): Promise<void> {
  await writes.catch(() => undefined);
  const touch = await readTouch();
  if (!touch) return;
  if (touch.liveShare && !(Date.parse(accountCreatedAt ?? '') > touch.expiresAt - TTL)) return;
  const key = `${wallet.toLowerCase()}:${touch.code}:${touch.subId ?? ''}`;
  if (attributed.has(key)) return;
  if (!await ensureWalletSession(wallet)) throw new Error('Sign in to attribute a referral');
  const { error } = await withWalletHeader(
    supabase.rpc('attribute_affiliate_referral' as never, { p_code: touch.code, p_sub_id: touch.subId } as never), wallet,
  );
  if (error) throw error;
  attributed.add(key);
}

/** Capture while signed out; attribution waits until the account is ready. */
export function watchAffiliateAttribution(wallet: string | null, accountCreatedAt?: string): () => void {
  let active = true;
  let retry: ReturnType<typeof setTimeout>;
  const handle = async (url?: string | null, attempt = 0) => {
    try {
      if (!active) return;
      if (url) await captureAffiliateUrl(url);
      if (active && wallet) await attributePendingReferral(wallet, accountCreatedAt);
    } catch {
      if (active && attempt < 3) {
        clearTimeout(retry);
        retry = setTimeout(() => { void handle(url, attempt + 1); }, 2000 * 2 ** attempt);
      }
    }
  };
  const links = Linking.addEventListener('url', ({ url }) => { void handle(url); });
  const appState = AppState.addEventListener('change', state => {
    if (state === 'active') void handle();
  });
  void captureInstallReferrer().catch(() => undefined)
    .then(() => Linking.getInitialURL()).catch(() => null).then(url => handle(url));
  return () => {
    active = false;
    clearTimeout(retry);
    links.remove();
    appState.remove();
  };
}
