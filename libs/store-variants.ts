import { appLocale } from "./date.util";

/**
 * Product options (size, colour, ...) on a store listing. Each option can set
 * its own price and stock; null means "same as the listing" / "unlimited".
 * The checkout function (live-checkout) re-reads these server-side, so the
 * client copy is display only. Same shape in riftn-web src/lib/store-variants.ts.
 */
export type ListingVariant = { id: string; label: string; price: number | null; stock: number | null };

/** Photos a product can carry in its swipe gallery. */
export const MAX_LISTING_PHOTOS = 10;
/** Options a product can carry. A print shop product comes with up to 100. */
export const MAX_LISTING_VARIANTS = 100;

export function readVariants(raw: unknown): ListingVariant[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v): v is Record<string, unknown> => !!v && typeof v === 'object' && typeof (v as any).id === 'string' && !!String((v as any).label || '').trim())
    .map(v => ({
      id: String(v.id),
      label: String(v.label).trim().slice(0, 60),
      price: v.price == null || v.price === '' || !Number.isFinite(Number(v.price)) || Number(v.price) <= 0 ? null : Number(v.price),
      stock: v.stock == null || v.stock === '' || !Number.isFinite(Number(v.stock)) ? null : Math.max(0, Math.floor(Number(v.stock))),
    }));
}

export function newVariantId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** Editor rows keep raw strings so a half-typed price never turns into 0. */
export type VariantDraft = { id: string; label: string; price: string; stock: string };

export function toDrafts(raw: unknown): VariantDraft[] {
  return readVariants(raw).map(v => ({
    id: v.id,
    label: v.label,
    price: v.price == null ? '' : String(v.price),
    stock: v.stock == null ? '' : String(v.stock),
  }));
}

/** Drafts with a name become saved options; blank rows are dropped. */
export function fromDrafts(drafts: VariantDraft[]): ListingVariant[] {
  return readVariants(drafts.filter(d => d.label.trim()).slice(0, MAX_LISTING_VARIANTS));
}

/** The price a variant sells at. */
export function variantPrice(listingPrice: number, v: ListingVariant | null | undefined): number {
  return v?.price != null ? v.price : listingPrice;
}

/** Lowest price across options, for "From $x" on cards. Null when every option costs the same. */
export function fromPrice(listingPrice: number, variants: ListingVariant[]): number | null {
  if (variants.length === 0) return null;
  const prices = variants.map(v => variantPrice(listingPrice, v));
  const min = Math.min(...prices);
  return prices.some(p => p !== min) ? min : null;
}

// One pair of formatters per language: toLocaleString builds a new one on every
// call, which is slow on Hermes, and every product row prints a price.
let usdFormat: { locale: string | undefined; whole: Intl.NumberFormat; cents: Intl.NumberFormat } | null = null;

/** "$24", and "$24.50" only when there are cents, as on web. */
export function usdText(value: number | string): string {
  const usd = Number(value) || 0;
  const locale = appLocale();
  if (!usdFormat || usdFormat.locale !== locale) {
    usdFormat = {
      locale,
      whole: new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
      cents: new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    };
  }
  return `$${(Number.isInteger(usd) ? usdFormat.whole : usdFormat.cents).format(usd)}`;
}
