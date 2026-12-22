import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../services/supabase";
import { withWalletHeader } from "../libs/supabase-wallet-client";
import { stableListingId } from "../libs/store-listing-id";
import { useWallet } from "./useStores";
import {
  connectPrintShop, disconnectPrintShop, getPrintShop, getPrintShopProduct, getPrintShopProducts, updatePrintShop, type PrintShop,
} from "../services/print-shop.service";

export function usePrintShop() {
  const wallet = useWallet();
  return useQuery({ queryKey: ["print-shop", wallet], queryFn: getPrintShop, enabled: !!wallet, retry: false });
}

export function usePrintShopActions() {
  const wallet = useWallet();
  const qc = useQueryClient();
  const onSuccess = (shop: PrintShop) => qc.setQueryData(["print-shop", wallet], shop);
  return {
    connect: useMutation({
      mutationFn: connectPrintShop,
      onSuccess: (shop) => {
        onSuccess(shop);
        void qc.invalidateQueries({ queryKey: ["print-shop-products"] });
      },
    }),
    update: useMutation({ mutationFn: updatePrintShop, onSuccess }),
    disconnect: useMutation({ mutationFn: disconnectPrintShop, onSuccess }),
  };
}

export function usePrintShopProducts(enabled: boolean) {
  const wallet = useWallet();
  return useInfiniteQuery({
    queryKey: ["print-shop-products", wallet],
    queryFn: ({ pageParam }) => getPrintShopProducts(pageParam),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next ?? undefined,
    enabled: enabled && !!wallet,
    retry: false,
  });
}

/**
 * Put a print shop product in the store, or bring its photos, options and
 * prices up to date. One product is always the same listing, so a second tap
 * can't make a copy. The seller's own title and description are kept.
 */
export function useListPrintShopProduct(storeId: string) {
  const wallet = useWallet();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ productId, listed }: { productId: string; listed: boolean }) => {
      if (!wallet) throw new Error("Not signed in");
      const addr = wallet.toLowerCase();
      const product = await getPrintShopProduct(productId);
      const id = await stableListingId(storeId, `print-shop:${productId}`);
      const fresh = { images: product.images, price: product.priceUsd, variants: product.variants };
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
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["my-store-listings"] });
      void qc.invalidateQueries({ queryKey: ["store-listings-browse"] });
    },
  });
}
