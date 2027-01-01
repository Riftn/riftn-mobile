import { apiClient } from '../libs/api.client';

/**
 * The outside wallet linked to an account, and getting a lost account back.
 * The server hands out the exact text to sign and makes every decision.
 * Twin of web's src/lib/api/dehub/cold-wallet.ts; `/api` is already in the base.
 */
export interface ColdWalletStatus {
  wallet: string | null;
  linkedAt: string | null;
  recovery: { enabled: boolean; usableFrom: string | null };
  /** Someone is getting THIS account back. */
  incoming: { startedAt: string; readyAt: string } | null;
  /** The account this one is getting back. */
  outgoing: { username: string | null; readyAt: string; expiresAt: string; ready: boolean } | null;
}

export type ColdWalletPurpose = 'link' | 'recovery-setup' | 'recover' | 'count';
export interface ColdWalletChallenge { challengeId: string; wallet: string; message: string; expiresAt: string }
export interface ColdWalletProof { challengeId: string; signature: string }
export interface TwoFactorProof { twoFactorCode?: string; twoFactorBackupCode?: string }

const call = <T>(path: string, method: 'GET' | 'POST' | 'DELETE', body?: object) =>
  apiClient.fetch<T>(`/cold-wallet${path}`, { method, ...(body ? { body: body as Record<string, unknown> } : {}) });

export const ColdWalletService = {
  status: () => call<ColdWalletStatus>('', 'GET'),
  challenge: (input: { purpose: ColdWalletPurpose; wallet?: string; username?: string }) =>
    call<ColdWalletChallenge>('/challenge', 'POST', input),
  link: (proof: ColdWalletProof) => call<ColdWalletStatus>('/link', 'POST', proof),
  unlink: () => call<ColdWalletStatus>('', 'DELETE'),
  enableRecovery: (proof: ColdWalletProof & TwoFactorProof) =>
    call<ColdWalletStatus & { code: string }>('/recovery', 'POST', proof),
  disableRecovery: () => call<ColdWalletStatus>('/recovery', 'DELETE'),
  startRecovery: (proof: ColdWalletProof & TwoFactorProof & { code: string }) =>
    call<ColdWalletStatus>('/recovery/start', 'POST', proof),
  cancelRecovery: () => call<ColdWalletStatus>('/recovery/cancel', 'POST', {}),
  finishRecovery: (twoFactor: TwoFactorProof = {}) =>
    call<{ address: string; username: string | null }>('/recovery/finish', 'POST', twoFactor),
};

/** Outside wallets whose tokens count for this profile's leaderboard place and badge. */
export type LinkedWalletState = 'waiting' | 'counting' | 'has_account' | 'copied' | 'not_allowed';
export interface LinkedWallet { wallet: string; tokens: number; countsFrom: string; state: LinkedWalletState; shared?: boolean }
export interface LinkedWallets {
  limit: number;
  waitDays: number;
  cooldownDays: number;
  /** The Tokens every wallet here shows and spends. `total` also counts what only the badge does. */
  balance?: number;
  own: number;
  total: number;
  wallets: LinkedWallet[];
  /** The cold wallet already linked to this account, when it can be added without signing again. */
  coldWallet: string | null;
}

export const LinkedWalletService = {
  status: () => apiClient.fetch<LinkedWallets>('/linked-wallets', { method: 'GET' }),
  add: (proof: ColdWalletProof | { coldWallet: true }) =>
    apiClient.fetch<LinkedWallets>('/linked-wallets', { method: 'POST', body: { ...proof } }),
  remove: (wallet: string) => apiClient.fetch<LinkedWallets>(`/linked-wallets/${wallet}`, { method: 'DELETE' }),
};
