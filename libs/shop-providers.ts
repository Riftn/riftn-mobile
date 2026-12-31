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
  /** Something to take to the site: what to tell its builder, or the key. */
  copy?: "guide" | "key";
}

export interface ShopInfo {
  name: string;
  /** The seller posts these from their own stock. */
  ownStock: boolean;
  /** A site the seller made. It has its own words, below. */
  built?: boolean;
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
  website: {
    name: "Website", ownStock: true, built: true,
    steps: [{ text: "siteStep1", copy: "guide" }, { text: "siteStep2", copy: "key" }, { text: "siteStep3" }, { text: "siteStep4" }],
    fields: [{ name: "url", label: "siteAddress" }],
  },
};

/** Which heading a shop goes under. */
export const SHOP_GROUPS = ["printed", "ownStock", "builtByYou"] as const;
export const groupOf = (provider: ShopProvider): (typeof SHOP_GROUPS)[number] => {
  const { built, ownStock } = SHOP_INFO[provider];
  return built ? "builtByYou" : ownStock ? "ownStock" : "printed";
};

const SITE_WORDS = {
  connect: "siteConnect", manage: "siteName", bodyOwn: "siteBody", submit: "siteCheck", tokenEnding: "siteKeyEnding", products: "siteProducts",
  empty: "siteEmpty", updated: "siteUpdated", disconnectAsk: "siteDisconnectAsk", disconnected: "siteDisconnected",
};

/** The text for a shop. Their own site is not a brand name, so it has its own sentences. */
export const shopText = (provider: ShopProvider, key: keyof typeof SITE_WORDS) =>
  `printShop.${SHOP_INFO[provider].built ? SITE_WORDS[key] : key === "submit" ? "connect" : key}`;

/** Printful items keep the id they had before there were other shops. */
export const listingKey = (provider: ShopProvider, productId: string) =>
  provider === "printful" ? `print-shop:${productId}` : `${provider}:${productId}`;
