import { shortKey, shortKeyRange } from "../libs/store-links";
import { readProducts } from "../libs/store-csv";
import { useTranslation as _useCopy } from 'react-i18next';
/**
 * Stores data layer
 * =================
 * Native port of the web app's use-stores.ts + use-store-reviews.ts. Same
 * Supabase tables (`stores`, `store_listings`, `store_orders`, `store_reviews`)
 * and the same RLS wallet header, so both clients see the same marketplace.
 *
 * Seller tooling (create store / create listing / fulfil orders) is not ported
 * yet — it needs the image-upload pipeline. Buying, browsing and reviewing are
 * complete.
 */
import { useMemo } from "react";
import {
  useQuery,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { supabase } from "../services/supabase";
import { withWalletHeader } from "../libs/supabase-wallet-client";
import { useUser } from "../context/AuthContext";
import { toastError, toastSuccess } from "../libs/toast";
import { createLogger } from "../libs/logger";
import { getTokenPrices } from "../libs/dhbPrice";
import {
  contentTypeForExtension,
  fileExtension,
  uploadLocalFileToBucket,
} from "../libs/storage-upload";

const log = createLogger("useStores");

export const STORE_CATEGORIES = [
  { value: "all", label: "All" },
  { value: "digital", label: "Digital" },
  { value: "merch", label: "Merch" },
  { value: "art", label: "Art" },
  { value: "service", label: "Services" },
  { value: "other", label: "Other" },
] as const;

export const STORE_SORTS = [
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price ↑" },
  { value: "price_desc", label: "Price ↓" },
] as const;

export interface Store {
  id: string;
  wallet_address: string;
  name: string;
  description: string | null;
  avatar_url: string | null;
  banner_url: string | null;
  created_at: string;
}

export interface StoreListing {
  id: string;
  store_id: string;
  wallet_address: string;
  title: string;
  description: string | null;
  price: number;
  category: string;
  images: string[] | null;
  /** Options (size, colour...) with their own price/stock; see libs/store-variants. */
  variants?: unknown;
  stock_quantity: number | null;
  is_digital: boolean;
  condition: string | null;
  shipping_info: string | null;
  /** Print-on-demand listings: bought on the provider's site, never via DHB checkout. */
  external_url?: string | null;
  pod_provider?: string | null;
  status: string;
  created_at: string;
  stores?: { name: string; avatar_url: string | null; wallet_address: string } | null;
}

export interface StoreOrder {
  id: string;
  listing_id: string;
  buyer_address: string;
  seller_address: string;
  amount: number;
  tx_hash: string;
  status: string;
  shipping_address: string | null;
  notes: string | null;
  created_at: string;
  store_listings?: { title: string; images: string[] | null; price: number } | null;
}

export interface StoreReview {
  id: string;
  listing_id: string;
  reviewer_address: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

export function useWallet(): string | null {
  const user = useUser() as any;
  return (user?.walletAddress || user?.address || null) as string | null;
}

// ── Prices ──────────────────────────────────────────────────────────────────

/**
 * USD prices keyed by symbol, from the same `get-dhb-price` edge function the
 * web wallet uses. Listings are priced in USD and settled in DHB.
 */
export function useTokenPrices() {
  return useQuery({
    queryKey: ["token-prices"],
    queryFn: getTokenPrices,
    staleTime: 60_000,
  });
}

// ── Media upload ────────────────────────────────────────────────────────────

/**
 * Upload a picked local image to the shared `store-media` bucket and return its
 * public URL. Web uploads a `File`; here the file is streamed off disk by
 * libs/storage-upload, the same as every other bucket upload in the app.
 * Path shape matches web's CreateListingDrawer.
 */
export async function uploadStoreMedia(
  localUri: string,
  folder: "listings" | "stores" = "listings",
): Promise<string> {
  const ext = fileExtension({ uri: localUri }, "jpg");
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  return uploadLocalFileToBucket({
    bucket: "store-media",
    path,
    uri: localUri,
    contentType: contentTypeForExtension(ext, "image/jpeg"),
    upsert: true,
  });
}

// ── My stores (seller) ──────────────────────────────────────────────────────

export function useMyStores() {
  const wallet = useWallet();
  return useQuery({
    queryKey: ["my-stores", wallet],
    queryFn: async () => {
      const addr = wallet!.toLowerCase();
      const { data, error } = await withWalletHeader(
        supabase
          .from("stores")
          .select("*")
          .eq("wallet_address", addr)
          .order("created_at", { ascending: true }),
        addr,
      );
      if (error) throw error;
      return (data || []) as Store[];
    },
    enabled: !!wallet,
  });
}

export function useCreateStore() {
  const { t: _copy } = _useCopy();
  const wallet = useWallet();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      id?: string;
      name: string;
      description?: string;
      avatar_url?: string;
      banner_url?: string;
    }) => {
      if (!wallet) throw new Error(_copy("copy.76d1efbeed2d", { defaultValue: "Sign in first" }));
      const addr = wallet.toLowerCase();
      const { data, error } = await withWalletHeader(
        supabase
          .from("stores")
          .insert({
            ...(params.id ? { id: params.id } : {}),
            wallet_address: addr,
            name: params.name,
            description: params.description || "",
            avatar_url: params.avatar_url || null,
            banner_url: params.banner_url || null,
          })
          .select()
          .single(),
        addr,
      );
      if (error) throw error;
      return data as Store;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-stores"] });
      toastSuccess(_copy("copy.b48875b564b2", { defaultValue: "Store created" }));
    },
    onError: (e: any) => {
      log.error("Create store failed:", e);
      toastError(e, _copy("copy.dd4cbcccd151", { defaultValue: "Couldn't create store" }));
    },
  });
}

export function useUpdateStore() {
  const { t: _copy } = _useCopy();
  const wallet = useWallet();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...updates
    }: {
      id: string;
      name?: string;
      description?: string;
      avatar_url?: string;
      banner_url?: string;
    }) => {
      if (!wallet) throw new Error(_copy("copy.76d1efbeed2d", { defaultValue: "Sign in first" }));
      const addr = wallet.toLowerCase();
      const { error } = await withWalletHeader(
        supabase.from("stores").update(updates).eq("id", id),
        addr,
      );
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-stores"] });
      qc.invalidateQueries({ queryKey: ["store"] });
      toastSuccess(_copy("copy.494f351679ab", { defaultValue: "Store updated" }));
    },
    onError: (e: any) => {
      log.error("Update store failed:", e);
      toastError(e, _copy("copy.716ad8641567", { defaultValue: "Couldn't update store" }));
    },
  });
}

export function useMyListings() {
  const wallet = useWallet();
  return useQuery({
    queryKey: ["my-store-listings", wallet],
    queryFn: async () => {
      const addr = wallet!.toLowerCase();
      const { data, error } = await withWalletHeader(
        supabase
          .from("store_listings")
          .select("*")
          .eq("wallet_address", addr)
          .order("created_at", { ascending: false }),
        addr,
      );
      if (error) throw error;
      return (data || []) as StoreListing[];
    },
    enabled: !!wallet,
  });
}

export function useStoreImport() {
  const wallet = useWallet();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ store, csv }: { store: { id: string; wallet_address: string }; csv: string }) => {
      if (!wallet || wallet.toLowerCase() !== store.wallet_address.toLowerCase()) throw new Error('Check the selected store.');
      const products = readProducts(csv);
      const hash = (await import('ethers')).utils.id;
      // Stable store-scoped identifiers protect against retries after a lost response.
      const batch = products.map(product => {
        const key = hash(store.id + ':' + product.title.toLowerCase()).slice(2, 34);
        const id = [key.slice(0, 8), key.slice(8, 12), key.slice(12, 16), key.slice(16, 20), key.slice(20)].join('-');
        return {
          ...product, id, store_id: store.id, wallet_address: wallet.toLowerCase(),
          status: 'active', category: 'other', condition: 'new', images: [], is_digital: false,
        };
      });
      const { error } = await withWalletHeader(supabase.from('store_listings').insert(batch), wallet);
      if (error?.code === '23505') throw new Error('A product was already imported. Remove duplicate titles and retry.');
      if (error) throw new Error(error.message);
      return batch.length;
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['my-store-listings'] });
      qc.invalidateQueries({ queryKey: ['store-listings-browse'] });
    },
  });
}

export function useCreateListing() {
  const { t: _copy } = _useCopy();
  const wallet = useWallet();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      store_id: string;
      title: string;
      description?: string;
      price: number;
      category: string;
      images: string[];
      variants?: { id: string; label: string; price: number | null; stock: number | null }[];
      stock_quantity?: number | null;
      is_digital: boolean;
      condition: string;
      shipping_info?: string;
      external_url?: string | null;
      pod_provider?: string | null;
      status?: string;
    }) => {
      if (!wallet) throw new Error(_copy("copy.76d1efbeed2d", { defaultValue: "Sign in first" }));
      const addr = wallet.toLowerCase();
      const { data, error } = await withWalletHeader(
        supabase
          .from("store_listings")
          .insert({ ...params, wallet_address: addr, images: params.images })
          .select()
          .single(),
        addr,
      );
      if (error) throw error;
      return data as StoreListing;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-store-listings"] });
      qc.invalidateQueries({ queryKey: ["store-listings-browse"] });
      toastSuccess(_copy("copy.c2e1e173fbc9", { defaultValue: "Listing created" }));
    },
    onError: (e: any) => {
      log.error("Create listing failed:", e);
      toastError(e, _copy("copy.c5bf66554c8f", { defaultValue: "Couldn't create listing" }));
    },
  });
}

export function useUpdateListing() {
  const { t: _copy } = _useCopy();
  const wallet = useWallet();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: { id: string; [key: string]: any }) => {
      if (!wallet) throw new Error(_copy("copy.76d1efbeed2d", { defaultValue: "Sign in first" }));
      const addr = wallet.toLowerCase();
      const { error } = await withWalletHeader(
        supabase.from("store_listings").update(updates).eq("id", id),
        addr,
      );
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-store-listings"] });
      qc.invalidateQueries({ queryKey: ["store-listings-browse"] });
    },
  });
}

export function useUpdateOrderStatus() {
  const { t: _copy } = _useCopy();
  const wallet = useWallet();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      if (!wallet) throw new Error(_copy("copy.76d1efbeed2d", { defaultValue: "Sign in first" }));
      const addr = wallet.toLowerCase();
      const { error } = await withWalletHeader(
        supabase.from("store_orders").update({ status }).eq("id", id),
        addr,
      );
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["store-orders"] });
    },
  });
}

// ── Browse ──────────────────────────────────────────────────────────────────

/**
 * The listings already on screen that also fit the new filter, while its own
 * load. Books under "Merch", followed by "nothing here", is worse than waiting.
 */
export function listingsThatFit(category?: string, search?: string) {
  return <T extends { title: string; category?: string | null }>(previous: InfiniteData<T[], number> | undefined) => {
    if (!previous) return undefined;
    const words = search?.trim().toLowerCase();
    const pages = previous.pages.map((page) => page.filter((listing) =>
      (!category || category === "all" || listing.category === category) && (!words || listing.title.toLowerCase().includes(words))));
    return pages.some((page) => page.length) ? { ...previous, pages } : undefined;
  };
}

export function useBrowseListings(category?: string, sort?: string, search?: string, physicalOnly = false) {
  const query = useInfiniteQuery({
    queryKey: ["store-listings-browse", "paged", category, sort, search, physicalOnly],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }): Promise<StoreListing[]> => {
      let q = supabase
        .from("store_listings")
        .select("*, stores(name, avatar_url, wallet_address)")
        .eq("status", "active");

      if (physicalOnly) q = q.eq("is_digital", false).in("category", ["merch", "art", "other"]);
      if (category && category !== "all") q = q.eq("category", category);
      if (search) q = q.ilike("title", `%${search}%`);

      if (sort === "price_asc") q = q.order("price", { ascending: true });
      else if (sort === "price_desc") q = q.order("price", { ascending: false });
      else q = q.order("created_at", { ascending: false });

      const { data, error } = await q.order("id", { ascending: true }).range(pageParam, pageParam + 49).abortSignal(signal);
      if (error) throw error;
      return (data || []) as StoreListing[];
    },
    getNextPageParam: (lastPage, pages) => lastPage.length === 50 ? pages.length * 50 : undefined,
    placeholderData: (previous) => listingsThatFit(category, search)(previous),
  });
  // Same array until a page actually changes: a fresh flat() every render hands
  // the grid new `data` on each keystroke and re-renders every card.
  const pages = query.data?.pages;
  const data = useMemo(() => pages?.flat(), [pages]);
  return { ...query, data };
}

export function useStoreById(storeId: string | undefined) {
  return useQuery({
    queryKey: ["store", storeId],
    queryFn: async () => {
      const range = shortKeyRange(storeId);
      if (range) {
        const { data, error } = await supabase.from("stores").select("*").gte("id", range[0]).lte("id", range[1]).limit(5);
        if (error) throw error;
        const rows = (data || []) as Store[];
        return rows.find((s) => shortKey(s.name, s.id) === storeId) ?? rows[0] ?? null;
      }
      const { data, error } = await supabase
        .from("stores")
        .select("*")
        .eq("id", storeId!)
        .maybeSingle();
      if (error) throw error;
      return data as Store | null;
    },
    enabled: !!storeId,
  });
}

/**
 * A single listing. `seed` is the row the browse grid already holds — the
 * select shape is identical, so the detail screen paints instantly.
 */
export function useStoreListing(listingId: string | undefined, seed?: StoreListing) {
  return useQuery({
    queryKey: ["store-listing", listingId],
    queryFn: async () => {
      const range = shortKeyRange(listingId);
      if (range) {
        const { data, error } = await supabase
          .from("store_listings")
          .select("*, stores(name, avatar_url, wallet_address)")
          .gte("id", range[0])
          .lte("id", range[1])
          .neq("status", "deleted")
          .limit(5);
        if (error) throw error;
        const rows = (data || []) as StoreListing[];
        return rows.find((l) => shortKey(l.title, l.id) === listingId) ?? rows[0] ?? null;
      }
      const { data, error } = await supabase
        .from("store_listings")
        .select("*, stores(name, avatar_url, wallet_address)")
        .eq("id", listingId!)
        .maybeSingle();
      if (error) throw error;
      return data as StoreListing | null;
    },
    enabled: !!listingId,
    placeholderData: seed,
  });
}

export function useStoreListings(storeId: string | undefined) {
  return useQuery({
    queryKey: ["store-listings", storeId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("store_listings")
        .select("*, stores(name, avatar_url, wallet_address)")
        .eq("store_id", storeId!)
        .eq("status", "active")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []) as StoreListing[];
    },
    enabled: !!storeId,
  });
}

// ── Orders ──────────────────────────────────────────────────────────────────

export function useMyOrders(type: "buyer" | "seller") {
  const wallet = useWallet();
  return useQuery({
    queryKey: ["store-orders", type, wallet],
    queryFn: async () => {
      const addr = wallet!.toLowerCase();
      let q = supabase
        .from("store_orders")
        .select("*, store_listings(title, images, price)");
      q = type === "buyer" ? q.eq("buyer_address", addr) : q.eq("seller_address", addr);
      const { data, error } = await withWalletHeader(
        q.order("created_at", { ascending: false }),
        addr,
      );
      if (error) throw error;
      return (data || []) as StoreOrder[];
    },
    enabled: !!wallet,
  });
}

// ── Reviews ─────────────────────────────────────────────────────────────────

export function useListingReviews(listingId: string | undefined) {
  return useQuery({
    queryKey: ["store-reviews", listingId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("store_reviews")
        .select("*")
        .eq("listing_id", listingId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []) as StoreReview[];
    },
    enabled: !!listingId,
  });
}

/** Reviews are gated on having actually bought the item, same as web. */
export function useHasPurchased(listingId: string | undefined) {
  const wallet = useWallet();
  return useQuery({
    queryKey: ["has-purchased", listingId, wallet],
    queryFn: async () => {
      const addr = wallet!.toLowerCase();
      const { data, error } = await withWalletHeader(
        supabase
          .from("store_orders")
          .select("id")
          .eq("listing_id", listingId!)
          .eq("buyer_address", addr)
          .limit(1),
        addr,
      );
      if (error) throw error;
      return (data?.length ?? 0) > 0;
    },
    enabled: !!listingId && !!wallet,
  });
}

export function useCreateReview() {
  const { t: _copy } = _useCopy();
  const wallet = useWallet();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: { listing_id: string; rating: number; comment?: string }) => {
      if (!wallet) throw new Error(_copy("copy.76d1efbeed2d", { defaultValue: "Sign in first" }));
      const addr = wallet.toLowerCase();
      const { data, error } = await withWalletHeader(
        supabase
          .from("store_reviews")
          .insert({
            listing_id: params.listing_id,
            reviewer_address: addr,
            rating: params.rating,
            comment: params.comment || "",
          })
          .select()
          .single(),
        addr,
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["store-reviews", vars.listing_id] });
      toastSuccess(_copy("copy.b0dd0a526e86", { defaultValue: "Review submitted" }));
    },
    onError: (e: any) => {
      log.error("Create review failed:", e);
      toastError(e, _copy("copy.31696badc2ca", { defaultValue: "Couldn't submit review" }));
    },
  });
}

export function averageRating(reviews: StoreReview[] | undefined): { avg: number; count: number } {
  if (!reviews || reviews.length === 0) return { avg: 0, count: 0 };
  return {
    avg: reviews.reduce((s, r) => s + r.rating, 0) / reviews.length,
    count: reviews.length,
  };
}
