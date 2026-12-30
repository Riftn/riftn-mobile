/** What the Stores page puts on its large picture and in its rows. */
export interface FrontListing {
  id: string;
  store_id: string;
  title: string;
  images?: unknown;
  stock_quantity?: number | null;
}

export const listingPhoto = (listing: Pick<FrontListing, 'images'>): string | undefined => {
  const first = Array.isArray(listing.images) ? listing.images[0] : undefined;
  return typeof first === 'string' && first ? first : undefined;
};

/**
 * The newest products with a photo that can still be bought. One per store, so
 * nobody fills the picture by listing ten things in a row.
 */
export function featuredListings<T extends FrontListing>(newestFirst: readonly T[], max = 5): T[] {
  const stores = new Set<string>();
  const featured: T[] = [];
  for (const listing of newestFirst) {
    if (featured.length === max) break;
    if (!listingPhoto(listing) || listing.stock_quantity === 0 || stores.has(listing.store_id)) continue;
    stores.add(listing.store_id);
    featured.push(listing);
  }
  return featured;
}

export interface ShopListing extends FrontListing {
  stores?: { name?: string | null } | null;
}

/** The newest few, then a row for each store with something to browse. One-product stores share the last grid. */
export function shopRows<T extends ShopListing>(newestFirst: readonly T[], freshMax = 8) {
  const byStore = new Map<string, T[]>();
  for (const listing of newestFirst) byStore.set(listing.store_id, [...(byStore.get(listing.store_id) ?? []), listing]);
  const shops: { id: string; name: string; listings: T[] }[] = [];
  const rest: T[] = [];
  for (const [id, listings] of byStore) {
    const name = listings[0].stores?.name;
    if (name && listings.length > 1) shops.push({ id, name, listings });
    else rest.push(...listings);
  }
  return { fresh: newestFirst.slice(0, freshMax), shops, rest };
}
