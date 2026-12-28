import { ethers } from 'ethers';
const { sha256, toUtf8Bytes, hexlify, verifyMessage } = ethers.utils;
export const platforms = {
  paypal: 'PayPal', venmo: 'Venmo', wise: 'Wise', cashapp: 'Cash App', alipay: 'Alipay',
  upi: 'UPI', revolut: 'Revolut', xmoney: 'X Money', chime: 'Chime', monzo: 'Monzo', zelle: 'Zelle',
} as const;
export type Platform = keyof typeof platforms;
export type Provider = { request(args: { method: string; params?: string[] }): Promise<unknown> };
export type Signer = { address: string; provider: Provider };

export async function signer(provider: Provider | null, expected?: string): Promise<Signer> {
  const accounts = await provider?.request({ method: 'eth_accounts' });
  const address = Array.isArray(accounts) && typeof accounts[0] === 'string' ? accounts[0].toLowerCase() : '';
  if (!provider || !/^0x[0-9a-f]{40}$/.test(address) || /^0x0+$/.test(address) ||
      (expected && address !== expected.toLowerCase())) throw Error('Wallet unavailable');
  return { address, provider };
}

export function identityMessage(address: string, target: string, body: string, expires: string) {
  return [
    'Peer API request v1', 'Audience: peer-prod', 'Wallet: ' + address.toLowerCase(),
    'Method: ' + (body ? 'POST' : 'GET'), 'Target: ' + target,
    'Body SHA-256: ' + sha256(toUtf8Bytes(body)).slice(2), 'Expires: ' + expires,
  ].join('\n');
}

async function identityRequest(wallet: Signer, platform: Platform, signal: AbortSignal, proof?: unknown) {
  const { address } = wallet;
  const target = proof ? '/v3/identity' : '/v3/identity?platform=' + platform + '&callerAddress=' + address;
  const body = proof ? JSON.stringify({ identityAttestation: proof }) : '';
  return signedPeer(wallet, target, body, signal);
}

export function orderAuthorization(wallet: Signer, request: Record<string, unknown>, signal: AbortSignal) {
  return signedPeer(wallet, '/v3/sign', JSON.stringify(request), signal);
}

export function orderPayee(wallet: Signer, intent: string, signal: AbortSignal) {
  if (!/^0x[a-f0-9]{64}$/i.test(intent)) throw Error('Invalid intent');
  return signedPeer(wallet, '/v2/makers/intent/' + intent, '', signal);
}

async function signedPeer(wallet: Signer, target: string, body: string, signal: AbortSignal) {
  const { address, provider } = wallet;
  const expires = String(Math.floor(Date.now() / 1000) + 180);
  const message = identityMessage(address, target, body, expires);
  await signer(provider, address);
  if (signal.aborted) throw Error('Cancelled');
  const signature = await provider.request({ method: 'personal_sign', params: [hexlify(toUtf8Bytes(message)), address] });
  if (typeof signature !== 'string' || verifyMessage(message, signature).toLowerCase() !== address || signal.aborted)
    throw Error('Wrong signer');
  const response = await fetch('https://api.zkp2p.xyz' + target, {
    method: body ? 'POST' : 'GET', signal, credentials: 'omit', redirect: 'error', cache: 'no-store',
    headers: {
      'X-Peer-Wallet-Address': address, 'X-Peer-Wallet-Expires': expires,
      'X-Peer-Wallet-Signature': signature, ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body || undefined,
  });
  if (!response.ok) throw Error('Peer request failed');
  const data = await response.json();
  if (data?.success !== true) throw Error('Peer refused the request');
  return data.responseObject;
}

export async function checkIdentity(wallet: Signer, platform: Platform, signal: AbortSignal) {
  const result = await identityRequest(wallet, platform, signal);
  if (result?.verified === false) return 0;
  const raw = result?.validUntil;
  const expiry = /^\d{10}$/.test(String(raw)) ? Number(raw) * 1000 :
    /^\d{13}$/.test(String(raw)) ? Number(raw) : Date.parse(raw);
  if (result?.verified !== true || !Number.isFinite(expiry)) throw Error('Invalid identity status');
  return expiry > Date.now() ? expiry : 0;
}
