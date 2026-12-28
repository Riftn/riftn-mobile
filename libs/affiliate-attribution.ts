import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { AppState, Platform } from 'react-native';
import { normalizeSubReferral, referralFromUrl, type ReferralTouch } from './affiliate-subref';
import { supabase } from '../services/supabase';
import { withWalletHeader } from './supabase-wallet-client';
import { ensureWalletSession } from './wallet-session';

const KEY = 'dehub-affiliate-first-touch';
const INSTALL_REFERRER_READ_KEY = 'dehub-install-referrer-read';
const TTL = 90 * 86400_000;
const VISITOR_KEY = 'dehub-affiliate-visitor';
// Server and phone clocks can disagree a little.
const CLOCK_GRACE_MS = 10 * 60_000;
// The App Store keeps no referrer, so riftn.com/r/CODE copies the invite link
// before sending an iPhone there. Only a fresh install looks for it.
const FRESH_INSTALL_MS = 24 * 3600_000;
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

async function visitorId(): Promise<string> {
  const existing = await AsyncStorage.getItem(VISITOR_KEY);
  if (existing) return existing;
  const fresh = typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  await AsyncStorage.setItem(VISITOR_KEY, fresh);
  return fresh;
}

/**
 * Count an invite link that opened in the app as a link visit, the same as
 * web does for riftn.com/r/CODE. Without it, people who joined from the app
 * showed up as joins with no visit and the joined share went over 100%.
 */
async function recordAppVisit(code: string, viewer?: string | null): Promise<void> {
  try {
    await supabase.rpc('record_affiliate_page_view' as never, {
      p_code: code,
      p_visitor_id: await visitorId(),
      p_source: 'app',
      p_viewer_address: viewer?.toLowerCase() || null,
    } as never);
  } catch { /* counting a visit must never block the link */ }
}

export function captureAffiliateUrl(url: string, viewer?: string | null): Promise<void> {
  const touch = referralFromUrl(url);
  if (!touch) return Promise.resolve();
  const expiresAt = Date.now() + TTL;
  // Older bundles on a rolled-back OTA must not treat a live touch as a
  // regular invite and credit a returning account.
  const stored = touch.liveShare ? { liveCode: touch.code, expiresAt } : { ...touch, expiresAt };
  const next = writes.catch(() => undefined).then(async () => {
    if (await readTouch()) return;
    await AsyncStorage.setItem(KEY, JSON.stringify(stored));
    if (!touch.liveShare) void recordAppVisit(touch.code, viewer);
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
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
  if (await AsyncStorage.getItem(INSTALL_REFERRER_READ_KEY)) return;
  if (Platform.OS === 'ios') {
    await captureClipboardInvite();
  } else {
    const referrer = await Application.getInstallReferrerAsync();
    if (referrer) await captureAffiliateUrl(`https://riftn.com/?${referrer.replace(/^[?&]+/, '')}`);
  }
  // A failed first-touch write must leave the Play referrer retryable.
  await AsyncStorage.setItem(INSTALL_REFERRER_READ_KEY, '1');
}

async function captureClipboardInvite(): Promise<void> {
  const installed = await Application.getInstallationTimeAsync().catch(() => null);
  if (!installed || Date.now() - installed.getTime() > FRESH_INSTALL_MS) return;
  if (await readTouch()) return;
  if (!await Clipboard.hasStringAsync().catch(() => false)) return;
  const text = (await Clipboard.getStringAsync().catch(() => '')).trim();
  if (!/^https?:\/\/[^/\s]+\/r\/[^\s]+$/i.test(text)) return;
  const touch = referralFromUrl(text);
  if (touch && !touch.liveShare) await captureAffiliateUrl(text);
}

const MISS_SENT_KEY = 'dehub-affiliate-miss-sent';
const NEW_MEMBER_MS = 7 * 86400_000;

type AffiliateMissReason = 'client_no_session' | 'client_created_before_link' | 'client_no_created_at' | 'client_call_failed';

/**
 * Tell the server a new member had an invite code on this phone but no
 * referral was written, so a lost join can be found and credited. Once per
 * wallet, code and reason; older accounts are skipped here and on the server.
 */
export async function reportAffiliateMiss(wallet: string, code: string, reason: AffiliateMissReason, accountCreatedAt?: string): Promise<void> {
  try {
    const created = Date.parse(accountCreatedAt ?? '');
    if (Number.isFinite(created) && Date.now() - created > NEW_MEMBER_MS) return;
    const key = `${wallet.toLowerCase()}:${code}:${reason}`;
    const sent = (await AsyncStorage.getItem(MISS_SENT_KEY))?.split(',') ?? [];
    if (sent.includes(key)) return;
    await AsyncStorage.setItem(MISS_SENT_KEY, [...sent, key].slice(-20).join(','));
    await supabase.rpc('report_affiliate_miss' as never, {
      p_wallet: wallet.toLowerCase(), p_code: code, p_reason: reason, p_platform: Platform.OS,
    } as never);
  } catch { /* a log line must never get in the way */ }
}

export async function attributePendingReferral(wallet: string, accountCreatedAt?: string): Promise<void> {
  await writes.catch(() => undefined);
  const touch = await readTouch();
  if (!touch) return;
  // Only a new account counts: one created after the link first opened.
  // Someone who already had an account and taps a link is a visitor, not a join.
  const arrival = touch.expiresAt - TTL;
  const created = Date.parse(accountCreatedAt ?? '');
  if (!Number.isFinite(created)) {
    if (!touch.liveShare) void reportAffiliateMiss(wallet, touch.code, 'client_no_created_at', accountCreatedAt);
    return;
  }
  if (!(created > (touch.liveShare ? arrival : arrival - CLOCK_GRACE_MS))) {
    if (!touch.liveShare) void reportAffiliateMiss(wallet, touch.code, 'client_created_before_link', accountCreatedAt);
    return;
  }
  const key = `${wallet.toLowerCase()}:${touch.code}:${touch.subId ?? ''}`;
  if (attributed.has(key)) return;
  if (!await ensureWalletSession(wallet)) {
    void reportAffiliateMiss(wallet, touch.code, 'client_no_session', accountCreatedAt);
    throw new Error('Sign in to attribute a referral');
  }
  const { error } = await withWalletHeader(
    supabase.rpc('attribute_affiliate_referral' as never, { p_code: touch.code, p_sub_id: touch.subId } as never), wallet,
  );
  if (error) {
    void reportAffiliateMiss(wallet, touch.code, 'client_call_failed', accountCreatedAt);
    throw error;
  }
  attributed.add(key);
}

export type InviteClaimResult = 'ok' | 'unknown_code' | 'account_too_old' | 'already_referred' | 'own_code' | 'failed';

/** Whether this wallet already has an inviter. Null when it could not be checked. */
export async function hasInviter(wallet: string): Promise<boolean | null> {
  const { data, error } = await supabase
    .from('affiliate_referrals' as never)
    .select('code')
    .eq('referred_address' as never, wallet.toLowerCase() as never)
    .limit(1);
  if (error) return null;
  return Array.isArray(data) && data.length > 0;
}

/** A new member types the code (or pastes the link) of whoever invited them. */
export async function claimInviteCode(wallet: string, input: string): Promise<InviteClaimResult> {
  if (!await ensureWalletSession(wallet)) return 'failed';
  const { data, error } = await withWalletHeader(
    supabase.rpc('claim_affiliate_invite_code' as never, { p_code: input.trim() } as never), wallet,
  ) as unknown as { data: string | null; error: unknown };
  if (error) return 'failed';
  switch (data) {
    case 'ok':
    case 'already_this_code': return 'ok';
    case 'unknown_code': return 'unknown_code';
    case 'account_too_old':
    case 'existing_affiliate': return 'account_too_old';
    case 'already_referred': return 'already_referred';
    case 'own_code': return 'own_code';
    default: return 'failed';
  }
}

/** Capture while signed out; attribution waits until the account is ready. */
export function watchAffiliateAttribution(wallet: string | null, accountCreatedAt?: string): () => void {
  let active = true;
  let retry: ReturnType<typeof setTimeout>;
  const handle = async (url?: string | null, attempt = 0) => {
    try {
      if (!active) return;
      if (url) await captureAffiliateUrl(url, wallet);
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
