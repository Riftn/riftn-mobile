/**
 * Earned NFTs: a creator gives an NFT to people who join their group, like a
 * post or buy a product. Claims are minted on BNB by the server, which pays
 * the gas. Same API as the web (riftn-backend src/earn-nft).
 */
import env from "../config/env";
import { apiClient } from "../libs/api.client";
import { getAuthToken } from "../libs/auth.utils";
import { ensureWalletSession } from "../libs/wallet-session";

/** jackpot_* are Riftn's own event NFTs: given by the server, never made or claimed here. */
export type EarnAction = "join_community" | "like_post" | "buy_product" | "jackpot_win" | "jackpot_entry";

export interface EarnClaim {
  status: "pending" | "minted" | "failed";
  txHash: string | null;
  txUrl: string | null;
}

export interface EarnNft {
  id: string;
  creator: string;
  creatorName: string | null;
  creatorAvatar: string | null;
  name: string;
  description: string;
  image: string | null;
  copies: number;
  claimed: number;
  left: number;
  action: EarnAction;
  targetId: string;
  targetName: string;
  targetImage: string | null;
  /** Web path of the group, post or product: /app/communities/<slug>, /app/post/<id>, /app/stores/<store>?listing=<id>. */
  targetLink: string;
  chainId: number;
  contract: string | null;
  tokenId: string | null;
  status: "open" | "ended";
  createdAt: string;
  claim: EarnClaim | null;
}

export interface ClaimResult {
  id: string;
  status: EarnClaim["status"];
  txHash: string | null;
  txUrl: string | null;
  contract: string | null;
  tokenId: string | null;
  error: string | null;
}

/** Most copies one earned NFT can give out. */
export const MAX_EARN_COPIES = 1_000_000;

/** Group and shop checks read Supabase under your own signed session. */
async function sessionToken(wallet: string): Promise<string | undefined> {
  try {
    return (await ensureWalletSession(wallet.toLowerCase()))?.token ?? undefined;
  } catch {
    return undefined;
  }
}

/** Signed in, the list says which ones you already claimed. */
async function asViewer() {
  const token = await getAuthToken().catch(() => null);
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  return { isAuthRequired: false, quiet: true, headers };
}

export const earnNfts = {
  list: async (params: { action?: EarnAction; targetId?: string; creator?: string; limit?: number } = {}) =>
    apiClient.fetch<{ items: EarnNft[] }>("/earn-nfts", {
      ...(await asViewer()),
      params: Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== "")),
    }),

  claimed: () => apiClient.fetch<{ items: EarnNft[] }>("/earn-nfts/claimed", { isAuthRequired: true }),

  eligibility: async (ids: string[], wallet: string) => {
    if (!ids.length) return { items: {} as Record<string, boolean> };
    return apiClient.fetch<{ items: Record<string, boolean> }>("/earn-nfts/eligibility", {
      isAuthRequired: true,
      quiet: true,
      method: "POST",
      body: { ids, walletSession: await sessionToken(wallet) },
    });
  },

  claim: async (id: string, wallet: string) =>
    apiClient.fetch<ClaimResult>(`/earn-nfts/${id}/claim`, {
      isAuthRequired: true,
      method: "POST",
      body: { walletSession: await sessionToken(wallet) },
    }),

  end: (id: string) => apiClient.fetch<{ id: string; status: "ended" }>(`/earn-nfts/${id}/end`, { isAuthRequired: true, method: "POST", body: {} }),

  create: async (input: {
    file: { uri: string; name: string; mimeType: string };
    name: string;
    description: string;
    copies: number;
    royaltyBps: number;
    action: EarnAction;
    targetId: string;
    wallet: string;
  }): Promise<EarnNft> => {
    const token = await getAuthToken();
    const form = new FormData();
    form.append("file", { uri: input.file.uri, name: input.file.name, type: input.file.mimeType } as unknown as Blob);
    form.append("name", input.name);
    form.append("description", input.description);
    form.append("copies", String(input.copies));
    form.append("royaltyBps", String(input.royaltyBps));
    form.append("action", input.action);
    form.append("targetId", input.targetId);
    const session = await sessionToken(input.wallet);
    if (session) form.append("walletSession", session);
    const base = env.API_URL || "https://api.dehub.io/api";
    const res = await fetch(`${base}/earn-nfts`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error || body?.message || `Upload failed (${res.status})`);
    return body as EarnNft;
  },
};
