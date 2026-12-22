import { apiClient } from "../libs/api.client";

/** A seller's own Printful store. Same shapes as riftn-web src/lib/api/dehub/print-shop.ts. */
export interface PrintShop {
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
  priceUsd: number;
  variants: { id: string; label: string; price: number; stock: null }[];
}

const PATH = "/print-shop";

export const getPrintShop = (): Promise<PrintShop> => apiClient.get(PATH, { quiet: true });
export const connectPrintShop = (apiKey: string): Promise<PrintShop> => apiClient.post(PATH, { apiKey }, { timeoutMs: 30_000 });
export const updatePrintShop = (body: { enabled?: boolean; dailyLimitUsd?: number; perPersonWeekly?: number }): Promise<PrintShop> =>
  apiClient.patch(PATH, body);
export const disconnectPrintShop = (): Promise<PrintShop> => apiClient.delete(PATH);
export const getPrintShopProducts = (offset: number): Promise<{ products: PrintShopRow[]; next: number | null }> =>
  apiClient.get(`${PATH}/products`, { params: { offset }, timeoutMs: 30_000 });
export const getPrintShopProduct = (id: string): Promise<PrintShopProduct> =>
  apiClient.get(`${PATH}/products/${id}`, { timeoutMs: 30_000 });
