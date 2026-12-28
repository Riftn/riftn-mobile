/**
 * Signs follows so they belong to the wallet, not our database. Same scheme
 * and wire formats as web (src/lib/follow-graph.ts) and the backend
 * (src/follow-graph): a device "follow key" the wallet OKs once, then every
 * follow/unfollow is signed by the key with no prompt.
 *
 * - Built-in wallet: OK'd silently while the wallet is open (signed by the
 *   Safe account, like sign-in); a locked wallet just waits, no unlock sheet.
 * - Connect Wallet (MetaMask etc. over WalletConnect): asked once, on a
 *   follow; "no" is remembered for 30 days.
 *
 * Nothing here can break a follow: every failure is swallowed.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Buffer } from 'buffer';
import * as SecureStore from 'expo-secure-store';
import { Wallet } from 'ethers';
import { apiClient } from './api.client';
import { getEoaSigningProvider, getSigningProvider, isExternalSigner, onEoaSigningProvider, OPEN_WALLET_METHOD } from './provider.registry';

type Action = 'follow' | 'unfollow';
interface Pending { action: Action; target: string; at: number }

const ADDRESS = /^0x[0-9a-f]{40}$/;
const DECLINE_MS = 30 * 24 * 60 * 60_000;
// SecureStore keys may only hold [A-Za-z0-9._-]; a 0x address qualifies.
const KEY = (w: string) => `riftn.followKey.${w}`;
const OK = (w: string) => `riftn.followKeyOk.${w}`;
const OUTBOX = (w: string) => `riftn.followOutbox.${w}`;
const DECLINED = (w: string) => `riftn.followKeyDeclined.${w}`;
const BACKFILLED = (w: string) => `riftn.followBackfilled.${w}`;

/** Must match backend keyMessage() byte for byte. */
export function keyMessage(wallet: string, key: string, issuedAt: Date): string {
  return [
    'Riftn follow key',
    '',
    'Let this key sign my follows and unfollows:',
    key,
    '',
    `Wallet: ${wallet}`,
    `Issued: ${issuedAt.toISOString()}`,
    '',
    'This cannot move funds. Cancel it any time in Riftn settings.',
  ].join('\n');
}

/** Must match backend proofMessage(). */
export function proofMessage(action: Action, follower: string, target: string, at: number): string {
  return `riftn-follow:v1:${action}:${follower}:${target}:${at}`;
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try { const raw = await AsyncStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
const writeJson = (key: string, value: unknown) => AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});

export async function personalSign(provider: any, message: string, from: string): Promise<string> {
  const hex = `0x${Buffer.from(message, 'utf8').toString('hex')}`;
  try {
    return await provider.request({ method: 'personal_sign', params: [hex, from] });
  } catch (e) {
    const error = e as { code?: number; message?: string };
    if (error?.code !== -32602 && !/invalid params|invalid parameters/i.test(error?.message ?? '')) throw e;
    return provider.request({ method: 'personal_sign', params: [from, hex] });
  }
}

/** The wallet's signature over its key OK, or null when we may not ask now. */
async function walletSignature(wallet: string, message: string, mayAsk: boolean, live?: any): Promise<string | null> {
  const session = getSigningProvider() ?? live;
  if (isExternalSigner()) {
    if (!mayAsk || Date.now() - (await readJson<number>(DECLINED(wallet), 0)) < DECLINE_MS) return null;
    try {
      return await personalSign(session, message, wallet);
    } catch {
      await writeJson(DECLINED(wallet), Date.now());
      return null;
    }
  }
  // Built-in wallet: only while it is open (the EOA signer is registered).
  const eoa = getEoaSigningProvider();
  if (typeof eoa?.request !== 'function') {
    // A connected wallet app that came back after a restart is only known to
    // the session: it signs for itself, and only on a tap.
    if (!mayAsk || typeof live?.request !== 'function') return null;
    try { return await personalSign(live, message, wallet); } catch { return null; }
  }
  try {
    // The account is usually the Safe the key owns: sign as the Safe.
    const accounts: string[] = (await session?.request?.({ method: 'eth_accounts' })) ?? [];
    if (accounts[0]?.toLowerCase() === wallet) return await personalSign(session, message, accounts[0]);
    const owner: string[] = (await eoa.request({ method: 'eth_accounts' })) ?? [];
    return await personalSign(eoa, message, owner[0] ?? wallet);
  } catch {
    return null;
  }
}

// Building a Wallet works out its public key, which costs as much as a
// signature: keep the one already built.
let builtKey: Wallet | null = null;
function walletFor(pk: string): Wallet {
  if (builtKey?.privateKey !== pk) builtKey = new Wallet(pk);
  return builtKey;
}

async function followKey(wallet: string, mayAsk: boolean, live?: any): Promise<Wallet | null> {
  let pk = await SecureStore.getItemAsync(KEY(wallet)).catch(() => null);
  if (pk && (await AsyncStorage.getItem(OK(wallet)).catch(() => null)) === '1') return walletFor(pk);
  if ((await readJson<number>(DECLINED(wallet), 0)) > Date.now()) return null; // turned off
  if (!pk) {
    pk = Wallet.createRandom().privateKey;
    await SecureStore.setItemAsync(KEY(wallet), pk);
  }
  // Reached on every run until the wallet has OK'd the key (a locked built-in
  // wallet never does), so this must not work the public key out each time.
  const key = walletFor(pk);
  const issuedAt = new Date();
  const signature = await walletSignature(wallet, keyMessage(wallet, key.address.toLowerCase(), issuedAt), mayAsk, live);
  if (!signature) return null;
  const res: any = await apiClient.post('/follow_graph/keys', { key: key.address, issuedAt: issuedAt.toISOString(), signature }, { isAuthRequired: true }).catch(() => null);
  if (!(res?.data ?? res)?.status) return null;
  await AsyncStorage.setItem(OK(wallet), '1').catch(() => {});
  return key;
}

/**
 * Signatures per run, and how they are spaced.
 *
 * A signature is pure JavaScript (ethers' elliptic curve maths) and on an
 * iPhone it takes tens of milliseconds of the one thread that also answers
 * taps. The old upload signed up to 500 in one Promise.all, back to back with
 * no break, and the once-a-day backlog signs every follow the account ever
 * made: someone following a few hundred people had the whole app stop
 * answering for many seconds right after tapping Follow (and on opening the
 * app), and quit it before it finished, so the same backlog ran again the
 * next time. Now each run signs a small handful, one at a time with a breath
 * in between, sends what it signed before signing more, and leaves the rest
 * for the next run.
 */
const SIGNS_PER_RUN = 24;
const PROOFS_PER_POST = 8;
const BREATH_MS = 40;
/** A follow's proof waits until the tap and its screen updates are done. */
let followSignDelayMs = 2_500;
/** A backlog too big for one run carries on at the next run after this. */
const BACKLOG_AGAIN_MS = 10 * 60_000;
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, BREATH_MS));

/** Signs and sends `items` a few at a time, within `budget`. Returns what went out. */
async function upload(wallet: string, key: Wallet, items: Pending[], budget: { left: number }): Promise<Pending[]> {
  const sent: Pending[] = [];
  for (let i = 0; i < items.length && budget.left > 0; i += PROOFS_PER_POST) {
    const proofs: (Pending & { signature: string })[] = [];
    for (const p of items.slice(i, i + PROOFS_PER_POST)) {
      if (budget.left <= 0) break;
      await breathe();
      proofs.push({ ...p, signature: await key.signMessage(proofMessage(p.action, wallet, p.target, p.at)) });
      budget.left--;
    }
    if (!proofs.length) break;
    await apiClient.post('/follow_graph/proofs', { proofs }, { isAuthRequired: true });
    sent.push(...proofs.map(({ action, target, at }) => ({ action, target, at })));
  }
  return sent;
}

let flushing: Promise<void> | null = null;

async function flush(wallet: string, mayAsk: boolean, live?: any) {
  const key = await followKey(wallet, mayAsk, live);
  if (!key) return;
  const budget = { left: SIGNS_PER_RUN };
  const outbox = await readJson<Pending[]>(OUTBOX(wallet), []);
  if (outbox.length) {
    // Newest first: the follow just made is the one worth proving now.
    let sent: Pending[] = [];
    try {
      sent = await upload(wallet, key, [...outbox].reverse(), budget);
    } finally {
      // Whatever went out is off the list even if a later post failed, so a
      // failure never has the same proofs signed again on every follow.
      if (sent.length) {
        const left = (await readJson<Pending[]>(OUTBOX(wallet), [])).filter((p) => !sent.some((q) => q.target === p.target && q.at === p.at));
        await writeJson(OUTBOX(wallet), left);
      }
    }
  }
  // Follows from before this (or another device) get signed a few per run
  // until none are left, then once a day.
  if (budget.left > 0 && Date.now() - (await readJson<number>(BACKFILLED(wallet), 0)) > 24 * 60 * 60_000) {
    const res: any = await apiClient.get('/follow_graph/me/unsigned', { isAuthRequired: true }).catch(() => null);
    const list: string[] = (res?.data ?? res)?.result ?? [];
    const at = Math.floor(Date.now() / 1000);
    const targets = list.filter((t) => ADDRESS.test(t));
    const sent = targets.length
      ? await upload(wallet, key, targets.map((target) => ({ action: 'follow' as const, target, at })), budget)
      : [];
    // All done: not again for a day. More left: the next run (a follow, the
    // app opening, the wallet opening) after a short wait picks it up.
    await writeJson(BACKFILLED(wallet), sent.length >= targets.length
      ? Date.now()
      : Date.now() - 24 * 60 * 60_000 + BACKLOG_AGAIN_MS);
  }
}

function run(wallet: string, mayAsk: boolean, live?: any) {
  if (flushing) return flushing;
  flushing = flush(wallet, mayAsk, live).catch(() => undefined).finally(() => { flushing = null; });
  return flushing;
}

/** Call after a follow/unfollow succeeded. Never throws, never blocks. */
export function signFollow(action: Action, follower: string, target: string) {
  const wallet = follower?.toLowerCase();
  const to = target?.toLowerCase();
  if (!ADDRESS.test(wallet ?? '') || !ADDRESS.test(to ?? '') || to === wallet) return;
  void (async () => {
    const outbox = (await readJson<Pending[]>(OUTBOX(wallet), [])).filter((p) => p.target !== to);
    outbox.push({ action, target: to, at: Math.floor(Date.now() / 1000) });
    await writeJson(OUTBOX(wallet), outbox.slice(-2000));
    // A follow is not a wallet action: queue the proof and sign it quietly when
    // the wallet can (Settings "Turn on" is the only place that asks), once
    // the follow's own screen updates have finished.
    await new Promise<void>((resolve) => setTimeout(resolve, followSignDelayMs));
    await run(wallet, false);
  })().catch(() => {});
}

/** Quiet catch-up (app open, wallet unlock): never prompts. */
export function syncFollowSignatures(wallet: string | null | undefined) {
  const w = wallet?.toLowerCase();
  if (w && ADDRESS.test(w)) void run(w, false);
}

/** Settings: is this device signing follows for this wallet? */
export async function followSigningOn(wallet: string): Promise<boolean> {
  const w = wallet.toLowerCase();
  return (await AsyncStorage.getItem(OK(w)).catch(() => null)) === '1';
}

/**
 * Settings "Turn on": asks now, even after an earlier no. `live` is the
 * session's provider (AuthContext): after the app restarts the registry is
 * empty until the wallet opens, so it is the only one that can open it.
 */
export async function turnOnFollowSigning(wallet: string, live?: any): Promise<boolean> {
  const w = wallet.toLowerCase();
  await AsyncStorage.multiRemove([DECLINED(w), BACKFILLED(w)]).catch(() => {});
  if (!isExternalSigner() && typeof getEoaSigningProvider()?.request !== 'function') {
    // Built-in wallet locked: this tap may open it.
    try { await (live ?? getSigningProvider())?.request?.({ method: OPEN_WALLET_METHOD }); }
    catch (e) { if ((e as Error)?.name === 'WalletLockedError') return false; }
  }
  // A quiet catch-up already running may not ask, so it can't stand in for this.
  if (flushing) await flushing;
  await run(w, true, live);
  return followSigningOn(w);
}

/** Settings "Turn off": cancels this device's key and stops asking. */
export async function turnOffFollowSigning(wallet: string): Promise<void> {
  const w = wallet.toLowerCase();
  const pk = await SecureStore.getItemAsync(KEY(w)).catch(() => null);
  if (pk) await apiClient.post('/follow_graph/keys/revoke', { key: walletFor(pk).address }, { isAuthRequired: true }).catch(() => null);
  await SecureStore.deleteItemAsync(KEY(w)).catch(() => {});
  await AsyncStorage.multiRemove([OK(w), OUTBOX(w)]).catch(() => {});
  await writeJson(DECLINED(w), Date.now() + 100 * 365 * 24 * 60 * 60_000);
}

// Catch up quietly whenever the built-in wallet opens: it can sign the key OK
// with no prompt then.
// (Guarded: tests that stub the registry may leave it out.)
if (typeof onEoaSigningProvider === 'function') onEoaSigningProvider(() => {
  setTimeout(() => {
    void (async () => {
      const accounts: string[] = (await getSigningProvider()?.request?.({ method: 'eth_accounts' })) ?? [];
      syncFollowSignatures(accounts[0]);
    })().catch(() => {});
  }, 5_000);
});

/** Test seam: how long a follow's proof waits before it is signed. */
export function __setFollowSignDelayForTests(ms: number): void {
  followSignDelayMs = ms;
}
