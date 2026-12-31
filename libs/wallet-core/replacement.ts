import { supabase } from '../../services/supabase';
import type { EncryptedPayload } from './crypto';
import { translateCopy as _translateCopy } from '../../i18n/copy';
import { predictSafeAddress } from './predict-safe-address';
import { createLogger } from '../logger';

const log = createLogger('wallet-replacement');

/** Uses the same atomic archive-and-replace RPC as the web client. */
export async function replaceStoredWallet(
  userId: string,
  expectedAddress: string,
  newAddress: string,
  payload: EncryptedPayload,
): Promise<void> {
  const { data: session, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || session.session?.user.id !== userId) throw new Error(_translateCopy('copy.2ecd146b7cf4', { defaultValue: 'Sign in again before replacing your wallet' }));
  const { data, error } = await (supabase as any).rpc('replace_user_wallet', {
    p_expected_address: expectedAddress,
    p_new_address: newAddress,
    p_encrypted_seed: payload.ciphertext,
    p_salt: payload.salt,
    p_iv: payload.iv,
    p_kdf_iterations: payload.iterations,
  });
  if (error) throw new Error(error.message || _translateCopy('copy.920b60b82e8d', { defaultValue: 'Could not replace your wallet' }));
  if (data?.eth_address?.toLowerCase() !== newAddress.toLowerCase()) throw new Error(_translateCopy('copy.96819289847d', { defaultValue: 'Wallet replacement was not confirmed' }));
}

export async function getPendingWalletReplacement(userId: string, address: string): Promise<{ oldAddress: string } | null> {
  const { data, error } = await (supabase as any).from('user_wallet_archives')
    .select('eth_address').eq('user_id', userId).eq('replacement_address', address.toLowerCase())
    .is('profile_rotated_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message || _translateCopy('copy.d4c5b246f104', { defaultValue: 'Could not check wallet replacement' }));
  return data ? { oldAddress: data.eth_address } : null;
}

export async function completeWalletReplacement(address: string): Promise<void> {
  const { error } = await (supabase as any).rpc('complete_wallet_replacement', { p_new_address: address });
  if (error) throw new Error(error.message || _translateCopy('copy.396bce49045a', { defaultValue: 'Could not finish wallet replacement' }));
}

/**
 * Close the archive once the account is signed in on the new wallet. Best
 * effort: the profile has already moved, so a failure here must not be shown
 * as a failed sign-in. replacementStillPending settles it later.
 */
export async function noteReplacementFinished(address: string): Promise<void> {
  try {
    await completeWalletReplacement(address);
  } catch (e) {
    log.warn('replacement:finish-deferred', e);
  }
}

/**
 * Does this replacement still have a profile to move?
 *
 * An app closed right after the move leaves the archive open although the
 * account already lives on the new wallet. Read as pending, that re-ran the
 * whole move at the next tip or post and cancelled the tip. A session already
 * on the new wallet's smart account is the proof that nothing is left to do.
 */
export async function replacementStillPending(
  userId: string,
  ownerAddress: string,
  sessionAddress: string | null | undefined,
): Promise<boolean> {
  if (!(await getPendingWalletReplacement(userId, ownerAddress))) return false;
  if (!sessionAddress || sessionAddress.toLowerCase() !== await predictSafeAddress(ownerAddress)) return true;
  await noteReplacementFinished(ownerAddress);
  return false;
}

/** The same check right after a sign-in, before anything asks for the wallet. */
export async function settleFinishedReplacement(userId: string, sessionAddress: string | null | undefined): Promise<void> {
  if (!sessionAddress) return;
  const { data, error } = await (supabase as any).from('user_wallet_archives')
    .select('replacement_address').eq('user_id', userId)
    .is('profile_rotated_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle();
  const replacement: string | undefined = data?.replacement_address;
  if (error || !replacement) return;
  if (sessionAddress.toLowerCase() === await predictSafeAddress(replacement)) await noteReplacementFinished(replacement);
}
