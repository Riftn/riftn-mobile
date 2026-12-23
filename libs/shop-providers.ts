import type { ShopProvider } from "../services/print-shop.service";

/** What each shop asks a seller for. Twin of riftn-web src/lib/shop-providers.ts. */
export interface ShopField {
  name: string;
  /** Under `printShop.` */
  label: string;
  secret?: boolean;
}

export interface ShopStep {
  /** Under `printShop.` */
  text: string;
  href?: string;
}

export interface ShopInfo {
  name: string;
  /** The seller posts these from their own stock. */
  ownStock: boolean;
  steps: ShopStep[];
  fields: ShopField[];
  /** Where products are made. WooCommerce lives on the seller's own site. */
  products?: string;
}

export const SHOP_INFO: Record<ShopProvider, ShopInfo> = {
  printful: {
    name: "Printful", ownStock: false, products: "https://www.printful.com/dashboard/store",
    steps: [{ text: "step1", href: "https://www.printful.com/dashboard/store" }, { text: "step2" }, { text: "step3", href: "https://developers.printful.com/tokens" }],
    fields: [{ name: "apiKey", label: "token", secret: true }],
  },
  printify: {
    name: "Printify", ownStock: false, products: "https://printify.com/app/store/products",
    steps: [{ text: "step2" }, { text: "printifyKey", href: "https://printify.com/app/account/api" }],
    fields: [{ name: "apiKey", label: "token", secret: true }],
  },
  gelato: {
    name: "Gelato", ownStock: false, products: "https://dashboard.gelato.com/",
    steps: [{ text: "gelatoStore", href: "https://dashboard.gelato.com/" }, { text: "gelatoKey", href: "https://dashboard.gelato.com/keys/manage" }],
    fields: [{ name: "storeId", label: "storePage" }, { name: "email", label: "email" }, { name: "apiKey", label: "apiKey", secret: true }],
  },
  woocommerce: {
    name: "WooCommerce", ownStock: true,
    steps: [{ text: "wooKeys" }, { text: "wooPaste" }],
    fields: [{ name: "url", label: "shopAddress" }, { name: "apiKey", label: "consumerKey", secret: true }, { name: "apiSecret", label: "consumerSecret", secret: true }],
  },
  shopify: {
    name: "Shopify", ownStock: true, products: "https://admin.shopify.com/",
    steps: [{ text: "shopifyApp", href: "https://dev.shopify.com/dashboard/" }, { text: "shopifyInstall" }, { text: "shopifyPaste" }],
    fields: [{ name: "shop", label: "shopifyAddress" }, { name: "clientId", label: "clientId" }, { name: "clientSecret", label: "clientSecret", secret: true }],
  },
};

/** Printful items keep the id they had before there were other shops. */
export const listingKey = (provider: ShopProvider, productId: string) =>
  provider === "printful" ? `print-shop:${productId}` : `${provider}:${productId}`;
