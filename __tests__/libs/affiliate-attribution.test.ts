jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(), setItem: jest.fn(),
}));
jest.mock('expo-linking', () => ({ addEventListener: jest.fn(), getInitialURL: jest.fn() }));
jest.mock('expo-application', () => ({ getInstallReferrerAsync: jest.fn(), getInstallationTimeAsync: jest.fn() }));
jest.mock('expo-clipboard', () => ({ hasStringAsync: jest.fn(), getStringAsync: jest.fn() }));
jest.mock('../../services/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('../../libs/supabase-wallet-client', () => ({ withWalletHeader: (query: unknown) => query }));
jest.mock('../../libs/wallet-session', () => ({ ensureWalletSession: jest.fn() }));
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../services/supabase';
import * as Application from 'expo-application';
import * as Clipboard from 'expo-clipboard';
import { Platform } from 'react-native';
import { attributePendingReferral, captureAffiliateUrl, captureInstallReferrer } from '../../libs/affiliate-attribution';
import { ensureWalletSession } from '../../libs/wallet-session';

const stored = new Map<string, string>();
const justNow = () => new Date(Date.now() + 1000).toISOString();
const attributeCalls = () => (supabase.rpc as jest.Mock).mock.calls.filter(([name]) => name === 'attribute_affiliate_referral');
beforeEach(() => {
  stored.clear();
  (AsyncStorage.getItem as jest.Mock).mockImplementation(async key => stored.get(key) ?? null);
  (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key, value) => { stored.set(key, value); });
  (supabase.rpc as jest.Mock).mockReset().mockResolvedValue({ error: null });
  (ensureWalletSession as jest.Mock).mockReset().mockResolvedValue({ token: 'signed-session' });
});
it('serializes competing arrivals and attributes the original tag after signup', async () => {
  await Promise.all([
    captureAffiliateUrl('https://riftn.com/r/PARENT?sub=john'),
    captureAffiliateUrl('https://riftn.com/r/OTHER?sub=sarah'),
  ]);
  await attributePendingReferral('0x1111111111111111111111111111111111111111', justNow());
  expect(supabase.rpc).toHaveBeenCalledWith('attribute_affiliate_referral', { p_code: 'PARENT', p_sub_id: 'john' });
});
it('leaves failed attribution retryable without changing the saved parent', async () => {
  await captureAffiliateUrl('https://riftn.com/r/PARENT?sub=team');
  await new Promise(resolve => setImmediate(resolve));
  (supabase.rpc as jest.Mock).mockClear();
  (supabase.rpc as jest.Mock).mockResolvedValueOnce({ error: new Error('offline') });
  await expect(attributePendingReferral('0x2222222222222222222222222222222222222222', justNow())).rejects.toThrow('offline');
  await attributePendingReferral('0x2222222222222222222222222222222222222222', justNow());
  expect(attributeCalls()).toHaveLength(2);
});
it('waits for a signed session and preserves attribution when signing is unavailable', async () => {
  await captureAffiliateUrl('https://riftn.com/r/PARENT?sub=crew');
  (ensureWalletSession as jest.Mock).mockResolvedValueOnce(null);
  await expect(attributePendingReferral('0x3333333333333333333333333333333333333333', justNow())).rejects.toThrow('Sign in');
  expect(attributeCalls()).toHaveLength(0);
  await attributePendingReferral('0x3333333333333333333333333333333333333333', justNow());
  expect(supabase.rpc).toHaveBeenCalledWith('attribute_affiliate_referral', { p_code: 'PARENT', p_sub_id: 'crew' });
});

it('credits the first live sharer only for a signup created after opening the link', async () => {
  const arrival = Date.now();
  await captureAffiliateUrl('https://riftn.com/app/post/1?live_ref=SHARER&sub=private');
  await captureAffiliateUrl('https://riftn.com/r/OTHER?sub=campaign');
  expect(JSON.parse(stored.get('dehub-affiliate-first-touch')!)).not.toHaveProperty('code');
  const wallet = '0x6666666666666666666666666666666666666666';
  await attributePendingReferral(wallet);
  await attributePendingReferral(wallet, new Date(arrival - 1000).toISOString());
  expect(supabase.rpc).not.toHaveBeenCalled();
  await attributePendingReferral(wallet, new Date(arrival + 1000).toISOString());
  await attributePendingReferral(wallet, new Date(arrival + 1000).toISOString());
  expect(supabase.rpc).toHaveBeenCalledTimes(1);
  expect(supabase.rpc).toHaveBeenCalledWith('attribute_affiliate_referral', { p_code: 'SHARER', p_sub_id: null });
});

describe('Play install referrer', () => {
  const originalOS = Platform.OS;
  beforeEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' }); });
  afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS }); });

  it('attributes a fresh install to the ref in its Play referrer, read only once', async () => {
    (Application.getInstallReferrerAsync as jest.Mock).mockResolvedValue('ref=INVITER&sub=promo&utm_source=share');
    await captureInstallReferrer();
    await captureInstallReferrer();
    expect(Application.getInstallReferrerAsync).toHaveBeenCalledTimes(1);
    await attributePendingReferral('0x4444444444444444444444444444444444444444', justNow());
    expect(supabase.rpc).toHaveBeenCalledWith('attribute_affiliate_referral', { p_code: 'INVITER', p_sub_id: 'promo' });
  });

  it('retries the Play referrer after a failed first-touch write', async () => {
    (Application.getInstallReferrerAsync as jest.Mock).mockResolvedValue('ref=INVITER');
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('storage unavailable'));
    await expect(captureInstallReferrer()).rejects.toThrow('storage unavailable');
    await captureInstallReferrer();
    expect(JSON.parse(stored.get('dehub-affiliate-first-touch')!)).toMatchObject({ code: 'INVITER' });
  });

  it('ignores organic installs', async () => {
    (Application.getInstallReferrerAsync as jest.Mock).mockResolvedValue('utm_source=google-play&utm_medium=organic');
    await captureInstallReferrer();
    await attributePendingReferral('0x5555555555555555555555555555555555555555', justNow());
    expect(supabase.rpc).not.toHaveBeenCalled();
  });
});

describe('App Store invite on the clipboard', () => {
  const originalOS = Platform.OS;
  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    (Clipboard.hasStringAsync as jest.Mock).mockReset().mockResolvedValue(true);
    (Clipboard.getStringAsync as jest.Mock).mockReset().mockResolvedValue('https://riftn.com/r/INVITER?sub=promo');
  });
  afterAll(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS }); });

  it('credits a fresh install from the copied invite link, read only once', async () => {
    (Application.getInstallationTimeAsync as jest.Mock).mockResolvedValue(new Date(Date.now() - 60_000));
    await captureInstallReferrer();
    await captureInstallReferrer();
    expect(Clipboard.getStringAsync).toHaveBeenCalledTimes(1);
    await attributePendingReferral('0x6666666666666666666666666666666666666666', justNow());
    expect(supabase.rpc).toHaveBeenCalledWith('attribute_affiliate_referral', { p_code: 'INVITER', p_sub_id: 'promo' });
  });

  it('never reads the clipboard of an older install', async () => {
    (Application.getInstallationTimeAsync as jest.Mock).mockResolvedValue(new Date(Date.now() - 30 * 86400_000));
    await captureInstallReferrer();
    expect(Clipboard.getStringAsync).not.toHaveBeenCalled();
  });
});

describe('only new accounts count as joins', () => {
  const wallet = '0x7777777777777777777777777777777777777777';
  it('does not credit an account that existed before the link opened', async () => {
    await captureAffiliateUrl('https://riftn.com/r/INVITER');
    await attributePendingReferral(wallet, '2024-01-01T00:00:00.000Z');
    await attributePendingReferral(wallet, new Date(Date.now() - 3600_000).toISOString());
    await attributePendingReferral(wallet);
    expect(attributeCalls()).toHaveLength(0);
  });

  it('credits an account made after the link opened', async () => {
    await captureAffiliateUrl('https://riftn.com/r/INVITER');
    await attributePendingReferral(wallet, justNow());
    expect(attributeCalls()).toEqual([['attribute_affiliate_referral', { p_code: 'INVITER', p_sub_id: null }]]);
  });

  it('counts the first invite link opened in the app as a visit', async () => {
    await captureAffiliateUrl('https://riftn.com/r/INVITER', '0xABCDEFabcdefABCDEFabcdefABCDEFabcdefABCD');
    await captureAffiliateUrl('https://riftn.com/r/OTHER');
    await new Promise(resolve => setImmediate(resolve));
    const visits = (supabase.rpc as jest.Mock).mock.calls.filter(([name]) => name === 'record_affiliate_page_view');
    expect(visits).toHaveLength(1);
    expect(visits[0][1]).toMatchObject({ p_code: 'INVITER', p_source: 'app', p_viewer_address: '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' });
    expect(typeof visits[0][1].p_visitor_id).toBe('string');
  });
});

describe('lost invite log', () => {
  const missCalls = () => (supabase.rpc as jest.Mock).mock.calls.filter(([name]) => name === 'report_affiliate_miss');

  it('reports a regular invite the account was made before, once', async () => {
    await captureAffiliateUrl('https://riftn.com/r/INVITER');
    const wallet = '0x7777777777777777777777777777777777777777';
    const before = new Date(Date.now() - 3600_000).toISOString();
    await attributePendingReferral(wallet, before);
    await attributePendingReferral(wallet, before);
    expect(attributeCalls()).toHaveLength(0);
    expect(missCalls()).toHaveLength(1);
    expect(missCalls()[0][1]).toMatchObject({ p_wallet: wallet, p_code: 'INVITER', p_reason: 'client_created_before_link' });
  });

  it('reports a code that could not be sent for want of a session', async () => {
    await captureAffiliateUrl('https://riftn.com/r/INVITER');
    (ensureWalletSession as jest.Mock).mockResolvedValueOnce(null);
    await expect(attributePendingReferral('0x8888888888888888888888888888888888888888', justNow())).rejects.toThrow('Sign in');
    expect(missCalls()[0][1]).toMatchObject({ p_reason: 'client_no_session' });
  });

  it('skips accounts older than a week', async () => {
    await captureAffiliateUrl('https://riftn.com/r/INVITER');
    await attributePendingReferral('0x9999999999999999999999999999999999999999', new Date(Date.now() - 8 * 86400_000).toISOString());
    expect(missCalls()).toHaveLength(0);
  });
});
