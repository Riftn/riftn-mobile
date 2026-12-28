import { AuthAdapter } from './authAdapter';
import { getSigningProvider, setEoaSigningProvider, setSigningProvider } from '../../libs/provider.registry';
import { NETWORK_URLS } from '../../config/web3.constants';
import { defaultChainId } from '../../config/constants';
import { getLocalAccountDetails } from '../../libs/wallets.local';
import { getAuthUser, getAuthMethod, getPreferredChainId, setPreferredChainId } from '../../libs/auth.utils';
import { ethers } from 'ethers';
import { ethersService } from '../ethers.service';
import { isChainAASupported } from '../../libs/wallet-core/smart-account';
import { setupSmartAccountInTime } from '../../libs/wallet-core/smart-account-in-time';
import { createLockedEip1193 } from './lockedProviderShim';
import { ensureAppKit, getAppKitInstance } from '../../config/reown.config';
import { createLogger } from '../../libs/logger';
import { selectSessionProvider } from '../../libs/wallet-core/session-provider';
import { assertWalletAddress } from '../../libs/wallet-core/assert-wallet-address';

const log = createLogger('LocalProviderAdapter');

type Eip1193Shim = {
  request: (args: { method: string; params?: any[] }) => Promise<any>;
  on?: (event: string, listener: (...args: any[]) => void) => void;
  removeListener?: (event: string, listener: (...args: any[]) => void) => void;
  chainConfig?: { chainId?: string | number };
};

function toHexChainId(id: number): string {
  return '0x' + id.toString(16);
}

/**
 * True when the signed-in address is not the key's own EOA — i.e. this account
 * was registered as its Safe smart account (see SignInScreen's completeLocalSignIn),
 * an address that only exists on the chains AA is configured for.
 */
function isSmartAccountAddress(identityAddress: string, privateKey: string): boolean {
  try {
    const pk = privateKey.startsWith('0x') ? privateKey : `0x${privateKey}`;
    return identityAddress.toLowerCase() !== new ethers.Wallet(pk).address.toLowerCase();
  } catch {
    return false;
  }
}

// Module-scoped override to allow switching chains for local (private key) accounts
let LOCAL_CHAIN_ID_OVERRIDE: number | null = null;
export function setLocalAuthChainId(id: number) {
  LOCAL_CHAIN_ID_OVERRIDE = id;
}

async function buildLocalEip1193FromPrivateKey(pk: string, chainId: number): Promise<{ shim: Eip1193Shim; signer: ethers.Wallet; provider: ethers.providers.JsonRpcProvider; address: string; chainId: number; } | null> {
  try {
    // Reuse the app's centralized provider (same endpoints as ethersService) for consistency
    const provider = ethersService.getProvider(chainId || defaultChainId) as ethers.providers.JsonRpcProvider;
    const normalizedPk = pk.startsWith('0x') ? pk : `0x${pk}`;
    const signer = new ethers.Wallet(normalizedPk, provider);
    const address = await signer.getAddress();
    const shim: Eip1193Shim = {
      request: async ({ method, params }: { method: string; params?: any[] }) => {
        const p = params || [];
        // Helper to normalize JSON-RPC tx (with "gas") into ethers TransactionRequest (with "gasLimit")
        const normalizeTx = (raw: any): ethers.providers.TransactionRequest => {
          if (!raw || typeof raw !== 'object') return {};
          const out: ethers.providers.TransactionRequest = {};
          if (raw.from) out.from = raw.from;
          if (raw.to) out.to = raw.to;
          if (raw.data) out.data = raw.data;
          if (raw.value !== undefined) {
            try { out.value = ethers.BigNumber.from(raw.value); } catch { out.value = raw.value; }
          }
          const gasLike = raw.gasLimit ?? raw.gas;
          if (gasLike !== undefined) {
            try { out.gasLimit = ethers.BigNumber.from(gasLike); } catch { out.gasLimit = gasLike; }
          }
          if (raw.gasPrice !== undefined) {
            try { out.gasPrice = ethers.BigNumber.from(raw.gasPrice); } catch { out.gasPrice = raw.gasPrice; }
          }
          if (raw.maxFeePerGas !== undefined) {
            try { out.maxFeePerGas = ethers.BigNumber.from(raw.maxFeePerGas); } catch { out.maxFeePerGas = raw.maxFeePerGas; }
          }
          if (raw.maxPriorityFeePerGas !== undefined) {
            try { out.maxPriorityFeePerGas = ethers.BigNumber.from(raw.maxPriorityFeePerGas); } catch { out.maxPriorityFeePerGas = raw.maxPriorityFeePerGas; }
          }
          if (raw.nonce !== undefined) out.nonce = Number(raw.nonce);
          if (chainId) out.chainId = chainId;
          return out;
        };
        switch (method) {
          case 'eth_accounts':
          case 'eth_requestAccounts':
            return [address];
          case 'eth_chainId':
            return toHexChainId(chainId);
          case 'eth_sign': {
            // params: [address, data]
            const [_addr, data] = p.length === 2 ? p : [undefined, p[0]];
            const msg = typeof data === 'string' ? data : String(data);
            return await signer.signMessage(ethers.utils.arrayify(msg));
          }
          case 'personal_sign': {
            // params: [data, address]
            const [data] = p;
            const msg = typeof data === 'string' ? data : String(data);
            return await signer.signMessage(ethers.utils.isHexString(msg) ? ethers.utils.arrayify(msg) : msg);
          }
          case 'eth_estimateGas': {
            const txRaw = (p && p[0]) || {};
            const tx = normalizeTx(txRaw);
            try {
              const est = await signer.estimateGas(tx as any);
              return ethers.utils.hexlify(est);
            } catch (e) {
              // Fallback to provider
              return await (provider as any).send(method, p);
            }
          }
          case 'eth_sendTransaction': {
            const txNorm = normalizeTx((p && p[0]) || {});
            const resp = await signer.sendTransaction(txNorm as any);
            return resp.hash;
          }
          case 'private_key':
            return normalizedPk;
          default:
            return await (provider as any).send(method, p);
        }
      },
      on: () => { /* no-op for local signer */ },
      removeListener: () => { /* no-op */ },
      chainConfig: { chainId },
    };
    return { shim, signer, provider, address, chainId };
  } catch {
    return null;
  }
}

export class LocalProviderAdapter implements AuthAdapter {
  private shim: Eip1193Shim | null = null;
  private signer: ethers.Wallet | null = null;
  private provider: ethers.providers.JsonRpcProvider | null = null;
  private address: string | null = null;
  private chainId: number = defaultChainId;

  async init(): Promise<void> {
    // lazily built when getProvider() is called
    return;
  }

  async getProvider(): Promise<any | null> {
    // Only serve a local provider if the stored method is 'local'
    let methodAddress: string | null = null;
    try {
      const { method, address } = await getAuthMethod();
      if (method && method !== 'local') {
        return null;
      }
      methodAddress = address;
    } catch {}
    // Prefer existing override set elsewhere
    const existing = getSigningProvider();
    if (existing) return existing;

    // Determine the active address. The persisted auth user is written only
    // after the provider is rebuilt during sign-in, so on a returning-user
    // social/email/phone sign-in it is still absent here and this used to
    // return null ("authAdapter.getProvider() returned null/undefined"),
    // leaving the whole session with no wallet provider. setAuthMethod has
    // already stored the address by then, so fall back to it.
    try {
      const user: any | null = await getAuthUser<any>();
      const activeAddr: string | undefined =
        user?.walletAddress || user?.address || methodAddress || undefined;
      if (activeAddr) {
        // Deliberately does NOT build from the stored key here.
        //
        // Reading the key raises a device-owner (fingerprint/face/passcode)
        // check, and this method runs on boot, on every provider health check
        // and after every chain switch — so building eagerly meant the app
        // asked people to authenticate just for launching it, which is the
        // complaint this change exists to answer. The locked shim defers that
        // to the first call that genuinely signs, and does the real build
        // itself at that point via buildFromStoredKey.
        //
        // It also covers the case where there is no key on this device at all
        // (a wallet unlockable only elsewhere). Returning null for that used
        // to read as "session is broken" everywhere downstream — blank
        // balances, failing health checks — and left nowhere to ask for the
        // unlock at the one moment the user would understand it.
        const lockedChainId = await this.resolveTargetChainId();
        const locked = createLockedEip1193(activeAddr, lockedChainId, () =>
          this.buildFromStoredKey(activeAddr),
        );
        log.info('serving locked provider, signing deferred', {
          address: `${activeAddr.slice(0, 6)}...${activeAddr.slice(-4)}`,
          chainId: lockedChainId,
        });
        this.address = activeAddr;
        this.chainId = lockedChainId;
        this.shim = locked;
        // Deliberately NOT written to the signing registry: that override is
        // preferred over everything above, so parking a locked shim there
        // would survive the unlock and keep serving stale answers.
        return locked as any;
      }
    } catch (e) {
      log.warn('getProvider failed', e);
    }
    return null;
  }

  /**
   * Chain to build on: the stored preference when it is usable, otherwise the
   * default. Split out of getProvider so the locked shim and the real one
   * cannot disagree about which chain the session is on.
   */
  private async resolveTargetChainId(): Promise<number> {
    let targetChainId = LOCAL_CHAIN_ID_OVERRIDE || this.chainId || defaultChainId;
    try {
      const pref = await getPreferredChainId();
      if (typeof pref === 'number' && !Number.isNaN(pref)) {
        targetChainId = pref;
      }
    } catch {}
    return targetChainId;
  }

  /**
   * Build the real signing provider from the key this device holds, or null
   * when it holds none. Also the rebuild hook the locked shim calls once an
   * unlock has put the key in place — so an unlocked session goes down exactly
   * the same path a never-locked one does, AA provider and all.
   */
  private async buildFromStoredKey(activeAddr: string): Promise<Eip1193Shim | null> {
    const details = await getLocalAccountDetails(activeAddr);
    if (!details?.privateKey) return this.adoptConnectedWallet(activeAddr);

    let targetChainId = await this.resolveTargetChainId();

    // A Safe smart account only exists on the chains AA is configured for.
    // Building this identity anywhere else silently demotes it to its owner
    // EOA -- a different address, and therefore a different backend account.
    // A preference naming such a chain could outlive the failed switch that
    // wrote it, so every launch rebuilt the wrong identity and every attempt
    // to switch away failed the same way. Fall back to the default chain and
    // forget the unusable preference instead.
    if (!isChainAASupported(targetChainId) && isSmartAccountAddress(activeAddr, details.privateKey)) {
      log.warn('preferred chain cannot host this smart account, falling back', {
        preferred: targetChainId,
        fallback: defaultChainId,
      });
      targetChainId = defaultChainId;
      try { await setPreferredChainId(defaultChainId); } catch {}
      LOCAL_CHAIN_ID_OVERRIDE = defaultChainId;
    }

    const built = await buildLocalEip1193FromPrivateKey(details.privateKey, targetChainId);
    if (!built) return null;
    await assertWalletAddress(built.address, activeAddr);

    // A Safe session must never fall back to sending from its owner EOA.
    // Conversely, an EOA session must not silently turn into a Safe session.
    const smartSession = activeAddr.toLowerCase() !== built.address.toLowerCase();
    const aaProvider = smartSession
      ? await setupSmartAccountInTime(built.address, details.privateKey, targetChainId)
      : null;
    const shimToUse = await selectSessionProvider(
      activeAddr, built.address, built.shim, aaProvider as Eip1193Shim | null,
    );
    // Keep the owner signer for key export and EOA-derived messaging, while
    // the account identity and transaction provider remain the session's.
    this.signer = built.signer;
    this.provider = built.provider;
    this.address = activeAddr;
    this.chainId = built.chainId;
    setEoaSigningProvider(built.shim as any);

    this.shim = shimToUse;
    setSigningProvider(shimToUse as any);
    return shimToUse;
  }

  /**
   * A session signed in through Connect Wallet has no key on this device — the
   * key lives in Trust Wallet / MetaMask. useWalletAuth registers that wallet
   * as the signer only for the sign-in itself, so after a relaunch (or a chain
   * switch, which clears the registry) every signature landed on the locked
   * shim and the unlock sheet had nothing to open. AppKit persists the pairing
   * across restarts; if it still names this session's address, hand its
   * provider back and let the wallet app pop up exactly as it does for a tip.
   */
  private async adoptConnectedWallet(activeAddr: string): Promise<Eip1193Shim | null> {
    try {
      const kit = getAppKitInstance() || await ensureAppKit();
      if (!kit?.getIsConnected?.()) return null;
      const connected = kit.getAddress?.();
      if (!connected || connected.toLowerCase() !== activeAddr.toLowerCase()) return null;
      const provider = kit.getWalletProvider?.() as any;
      if (!provider || typeof provider.request !== 'function') return null;
      log.info('adopted connected external wallet as signer', {
        address: `${activeAddr.slice(0, 6)}...${activeAddr.slice(-4)}`,
      });
      this.address = activeAddr;
      this.shim = provider as Eip1193Shim;
      setSigningProvider(provider);
      return provider as Eip1193Shim;
    } catch (e) {
      log.warn('adoptConnectedWallet failed', e);
      return null;
    }
  }

  async getAccounts(): Promise<string[]> {
    // Ask the live shim first, falling back only to the same session account
    // identity. The owner EOA is kept separately for signing and key export.
    const prov: any = this.shim || (await this.getProvider());
    if (prov?.request) {
      try {
        const accounts = await prov.request({ method: 'eth_accounts' });
        if (Array.isArray(accounts) && accounts.length) return accounts;
      } catch {}
    }
    return this.address ? [this.address] : [];
  }

  async getChainId(): Promise<number | undefined> {
    if (this.provider) return this.chainId;
    const prov: any = await this.getProvider();
    if (!prov?.request) return undefined;
    try { const raw = await prov.request({ method: 'eth_chainId' }); return typeof raw === 'string' && raw.startsWith('0x') ? parseInt(raw, 16) : Number(raw) || undefined; } catch { return undefined; }
  }

  async getPrivateKey(): Promise<string | undefined> {
    if (this.signer) return (this.signer.privateKey as string);
    const prov: any = await this.getProvider();
    if (!prov?.request) return undefined;
    try { const pk = await prov.request({ method: 'private_key' }); return typeof pk === 'string' ? pk : undefined; } catch { return undefined; }
  }
}
