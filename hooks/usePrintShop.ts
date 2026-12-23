import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../services/supabase";
import { withWalletHeader } from "../libs/supabase-wallet-client";
import { listingKey } from "../libs/shop-providers";
import { stableListingId } from "../libs/store-listing-id";
import { useWallet } from "./useStores";
import {
  connectPrintShop, disconnectPrintShop, getPrintShopProduct, getPrintShopProducts, getPrintShops, getSiteKey, updatePrintShop,
  type PrintShop, type ShopProvider,
} from "../services/print-shop.service";

export function usePrintShops() {
  const wallet = useWallet();
  return useQuery({
    queryKey: ["print-shops", wallet],
    queryFn: getPrintShops,
    enabled: !!wallet,
    retry: false,
  });
}

export function usePrintShopActions(provider: ShopProvider) {
  const wallet = useWallet();
  const qc = useQueryClient();
  const onSuccess = (shop: PrintShop) =>
    qc.setQueryData<PrintShop[]>(["print-shops", wallet], (all) => all?.map((s) => (s.provider === shop.provider ? shop : s)));
  return {
    connect: useMutation({
      mutationFn: (keys: Record<string, string>) => connectPrintShop(provider, keys),
      onSuccess: (shop) => {
        onSuccess(shop);
        void qc.invalidateQueries({ queryKey: ["print-shop-products", wallet, provider] });
      },
    }),
    update: useMutation({ mutationFn: (body: Parameters<typeof updatePrintShop>[1]) => updatePrintShop(provider, body), onSuccess }),
    disconnect: useMutation({ mutationFn: () => disconnectPrintShop(provider), onSuccess }),
  };
}

/** Asked for once, when the seller opens the screen. Kept out of memory after it. */
export function useSiteKey(wanted: boolean) {
  const wallet = useWallet();
  return useQuery({
    queryKey: ["site-key", wallet], queryFn: getSiteKey, enabled: wanted && !!wallet, retry: 1, gcTime: 0, staleTime: Infinity,
  });
}

export function usePrintShopProducts(provider: ShopProvider) {
  const wallet = useWallet();
  return useInfiniteQuery({
    queryKey: ["print-shop-products", wallet, provider],
    queryFn: ({ pageParam }) => getPrintShopProducts(provider, pageParam),
    initialPageParam: "",
    getNextPageParam: (last) => (last.next == null ? undefined : String(last.next)),
    enabled: !!wallet,
    retry: false,
  });
}

/**
 * Put a shop's product in the store, or bring its photos, options and prices
 * up to date. One product is always the same listing, so a second tap can't
 * make a copy. The seller's own title and description are kept.
 * Resolves to `ask` when the shop has no price: call again with one.
 */
export function useListPrintShopProduct(storeId: string, provider: ShopProvider) {
  const wallet = useWallet();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ productId, listed, price }: { productId: string; listed: boolean; price?: number }): Promise<{ ask?: number | null }> => {
      if (!wallet) throw new Error("Not signed in");
      const addr = wallet.toLowerCase();
      const product = await getPrintShopProduct(provider, productId);
      const base = product.priceUsd ?? price;
      if (!base) return { ask: product.suggestedUsd ?? null };
      const id = await stableListingId(storeId, listingKey(provider, productId));
      const fresh = { images: product.images, price: base, variants: product.variants.map((v) => ({ ...v, price: v.price ?? base })) };
      const refresh = (extra: { status?: string } = {}) =>
        withWalletHeader(supabase.from("store_listings").update({ ...fresh, ...extra }).eq("id", id).eq("wallet_address", addr), addr);
      let { error } = listed
        ? await refresh()
        : await withWalletHeader(
            supabase.from("store_listings").insert({
              ...fresh, id, store_id: storeId, wallet_address: addr, title: product.title, description: "",
              category: "merch", condition: "new", is_digital: false, stock_quantity: null, status: "active",
            }),
            addr,
          );
      // Listed before and removed since: bring it back.
      if (error?.code === "23505") ({ error } = await refresh({ status: "active" }));
      if (error) throw new Error(error.message);
      return {};
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["my-store-listings"] });
      void qc.invalidateQueries({ queryKey: ["store-listings-browse"] });
    },
  });
}
