/**
 * Phone, email and Telegram on one account: Settings > Ways to sign in, and
 * the backups on the code screen. The `login-methods` edge function owns every
 * rule and answers with copy that can be shown as it is. Same as the website's
 * src/lib/login-methods.ts.
 */
import { supabase } from '../supabase';
import { getStoredSupabaseUserId } from '../../libs/auth.utils';
import { getSupabaseUserId, requestTelegramPayload, sendPhoneOtp } from './supabaseAuth.service';
import { getEmailLinkStatus } from '../email-link.service';
import type { PhoneProof } from '../../components/auth/usePhoneCheck';

export interface LoginMethods {
  phone: string | null;
  email: string | null;
  telegram: { name: string | null; removable: boolean } | null;
}

let enabled: Promise<boolean> | null = null;

/** The server part goes out on its own schedule: offer nothing until it is there. */
export function loginMethodsEnabled(): Promise<boolean> {
  enabled ??= supabase.functions
    .invoke('login-methods', { method: 'GET' })
    .then(({ data, error }) => !error && data?.enabled === true, () => false)
    .then((on) => {
      if (!on) enabled = null;
      return on;
    });
  return enabled;
}

/**
 * Whether the sign-in session on this phone belongs to the profile on screen.
 * With several profiles saved it can belong to another one, and a number added
 * here would then open that one instead.
 */
async function sessionIsThisProfile(): Promise<boolean> {
  const [uid, current] = await Promise.all([getSupabaseUserId(), getStoredSupabaseUserId()]);
  if (!uid) return false;
  if (current) return uid === current;
  // Connecting a wallet leaves no note of the email login behind: ask the account whose it is.
  return uid === (await getEmailLinkStatus())?.identityId;
}

async function call(body: Record<string, unknown>): Promise<LoginMethods> {
  if (!(await sessionIsThisProfile())) throw new Error('Sign in again to change how you sign in.');
  const { data, error } = await supabase.functions.invoke('login-methods', { body });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data.methods;
}

/** Null when nobody is signed in with a login these can be added to. */
export async function getLoginMethods(): Promise<LoginMethods | null> {
  return (await sessionIsThisProfile()) ? call({ action: 'status' }) : null;
}

export const requestLinkCode = (phone: string, proof: PhoneProof) => sendPhoneOtp(phone, proof);
export const linkPhone = (phone: string, code: string) => call({ action: 'link-phone', phone, code });
export const unlinkTelegram = () => call({ action: 'unlink-telegram' });

/** Null when the person closed Telegram's page. */
export async function linkTelegram(): Promise<LoginMethods | null> {
  const tgAuthResult = await requestTelegramPayload();
  return tgAuthResult ? call({ action: 'link-telegram', tgAuthResult }) : null;
}
