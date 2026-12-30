import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthState, useUser } from "../context/AuthContext";
import { apiClient } from "../libs/api.client";

type Environment = "Production" | "Sandbox";
type Purchase = { id: string; token: string; signedTransaction: string };
type PackResult = ({ status: "purchased" } & Purchase) | { status: "pending" | "cancelled" };
type StoreBridge = {
  riftPurchaseEnvironment(): Promise<Environment>;
  riftPackPrice(id: string): Promise<string | null>;
  purchaseRiftPack(id: string, token: string): Promise<PackResult>;
  unfinishedRiftPurchases(): Promise<Purchase[]>;
  finishRiftPurchase(id: string): Promise<void>;
  addListener(event: "onRiftPurchase", callback: (purchase: Purchase) => void): { remove(): void };
};
type CreditWallet = {
  accountToken: string;
  balance: number;
  received: number;
  pack: { id: string; credits: number };
};

const bridge: StoreBridge | null = Platform?.OS === "ios"
  ? require("expo-modules-core").requireOptionalNativeModule("RiftnMediaBridge")
  : null;
// Retired by Token packs: a build that can sell Tokens through Apple (it has
// buyTokenPack) tips from the Tokens balance instead of separate credits.
export const RIFT_TIP_PURCHASES_AVAILABLE = Boolean(bridge?.purchaseRiftPack) && !(bridge as any)?.buyTokenPack
  && parseInt(String(Platform?.Version), 10) >= 16;
const WALLET_QUERY = "rift-tip-credit-wallet";

function useCreditAddress() {
  const { isSignedIn } = useAuthState();
  const user = useUser();
  return isSignedIn ? (user?.walletAddress ?? user?.address)?.toLowerCase() : undefined;
}

export function useRiftTipCredits(enabled: boolean) {
  const address = useCreditAddress();
  const environment = useQuery({
    queryKey: ["rift-tip-store-environment"],
    queryFn: () => bridge!.riftPurchaseEnvironment(),
    enabled: enabled && !!address && RIFT_TIP_PURCHASES_AVAILABLE,
    staleTime: Infinity,
    retry: false,
  });
  const wallet = useQuery({
    queryKey: [WALLET_QUERY, address, environment.data],
    queryFn: () => apiClient.fetch<CreditWallet>("/rift-tip-credits/wallet", { params: { environment: environment.data! } }),
    enabled: enabled && !!address && !!environment.data && RIFT_TIP_PURCHASES_AVAILABLE,
    staleTime: 15_000,
  });
  return { ...wallet, environment: environment.data, environmentFailed: environment.isError, signedIn: !!address };
}

export function useRiftPackPrice(productId: string | undefined) {
  return useQuery({
    queryKey: ["rift-tip-pack-price", productId],
    queryFn: () => bridge!.riftPackPrice(productId!),
    enabled: !!productId && RIFT_TIP_PURCHASES_AVAILABLE,
    staleTime: 60_000,
    retry: false,
  });
}

export function useRiftTipCreditSummary(enabled: boolean) {
  const address = useCreditAddress();
  return useQuery({
    queryKey: [WALLET_QUERY, address, "Production"],
    queryFn: () => apiClient.fetch<CreditWallet>("/rift-tip-credits/wallet", { quiet: true }),
    enabled: enabled && !!address,
    staleTime: 60_000,
    retry: false,
  });
}

async function finishPurchase(purchase: Purchase) {
  await apiClient.post("/rift-tip-credits/purchase", { signedTransaction: purchase.signedTransaction });
  await bridge!.finishRiftPurchase(purchase.id);
}

export async function buyRiftTipPack(productId: string, accountToken: string) {
  const outstanding = (await bridge!.unfinishedRiftPurchases()).filter(purchase => purchase.token === accountToken);
  if (outstanding.length) {
    for (const purchase of outstanding) await finishPurchase(purchase);
    return "purchased";
  }
  const result = await bridge!.purchaseRiftPack(productId, accountToken);
  if (result.status === "purchased") await finishPurchase(result);
  return result.status;
}

export function sendRiftCreditTip(input: {
  environment: Environment; key: string; credits: number; tokenId?: number; commentId?: string; requestId?: string; requestCommentId?: string; chatMessageId?: string; to?: string;
}) {
  return apiClient.post("/rift-tip-credits/tip", input);
}

export function RiftPurchaseRecovery() {
  const wallet = useRiftTipCredits(RIFT_TIP_PURCHASES_AVAILABLE);
  const queryClient = useQueryClient();
  const token = wallet.data?.accountToken;
  useEffect(() => {
    if (!bridge || !token || !RIFT_TIP_PURCHASES_AVAILABLE) return;
    const store = bridge;
    const settle = async (purchase: Purchase) => {
      if (purchase.token !== token) return;
      try {
        await finishPurchase(purchase);
        await queryClient.invalidateQueries({ queryKey: [WALLET_QUERY] });
      } catch {
        // StoreKit retains an unfinished transaction until the server accepts it.
      }
    };
    const recover = () => { void store.unfinishedRiftPurchases().then(items => items.forEach(settle)).catch(() => {}); };
    const purchase = store.addListener("onRiftPurchase", item => { void settle(item); });
    const foreground = AppState.addEventListener("change", state => { if (state === "active") recover(); });
    recover();
    return () => { purchase.remove(); foreground.remove(); };
  }, [queryClient, token]);
  return null;
}
