import { apiClient } from "../libs/api.client";

/** The shops a seller can connect. Same shapes in riftn-web src/lib/api/dehub/print-shop.ts. */
export type ShopProvider = "printful" | "printify" | "gelato" | "woocommerce" | "shopify" | "website";

export interface PrintShop {
  provider: ShopProvider;
  connected: boolean;
  /** This account's print shop is set up by the team, not here. */
  managed?: boolean;
  enabled?: boolean;
  storeName?: string;
  keyHint?: string;
  dailyLimitUsd?: number;
  perPersonWeekly?: number;
  spentTodayUsd?: number;
}

export interface PrintShopRow {
  id: string;
  title: string;
  image: string | null;
  options: number;
}

export interface PrintShopProduct {
  id: string;
  title: string;
  images: string[];
  /** Null when the shop gave no price we can use: the seller types one. */
  priceUsd: number | null;
  suggestedUsd?: number;
  variants: { id: string; label: string; price: number | null; stock: null }[];
}

const PRINTFUL = "/print-shop";
const LINKS = "/shop-links";
const path = (provider: ShopProvider) => (provider === "printful" ? PRINTFUL : `${LINKS}/${provider}`);

const named = async (provider: ShopProvider, call: Promise<Omit<PrintShop, "provider">>): Promise<PrintShop> => ({ ...(await call), provider });

const KNOWN: readonly string[] = ["printful", "printify", "gelato", "woocommerce", "shopify", "website"] satisfies ShopProvider[];

/** Printful first. The others show up once the server knows them. */
export async function getPrintShops(): Promise<PrintShop[]> {
  const [printful, others] = await Promise.all([
    named("printful", apiClient.get(PRINTFUL, { quiet: true })),
    (apiClient.get(LINKS, { params: { sites: 1 }, quiet: true }) as Promise<{ shops: PrintShop[] }>).then((r) => r.shops ?? [], () => []),
  ]);
  // A shop newer than this version has no screen here.
  return [printful, ...others.filter((s) => KNOWN.includes(s.provider))];
}

/** The key for a site the seller built, and what to tell whatever built it. */
export const getSiteKey = (): Promise<{ key: string; guide: string }> => apiClient.post(`${LINKS}/website/key`, {});

export const connectPrintShop = (provider: ShopProvider, keys: Record<string, string>) =>
  named(provider, apiClient.post(path(provider), keys, { timeoutMs: 60_000 }));
export const updatePrintShop = (provider: ShopProvider, body: { enabled?: boolean; dailyLimitUsd?: number; perPersonWeekly?: number }) =>
  named(provider, apiClient.patch(path(provider), body));
export const disconnectPrintShop = (provider: ShopProvider) => named(provider, apiClient.delete(path(provider)));
export const getPrintShopProducts = (provider: ShopProvider, from: string): Promise<{ products: PrintShopRow[]; next: string | number | null }> =>
  apiClient.get(`${path(provider)}/products`, {
    params: provider === "printful" ? { offset: from || "0" } : { cursor: from }, timeoutMs: 45_000,
  });
export const getPrintShopProduct = (provider: ShopProvider, id: string): Promise<PrintShopProduct> =>
  apiClient.get(`${path(provider)}/products/${id}`, { timeoutMs: 60_000 });
