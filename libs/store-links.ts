/**
 * Short shop links: riftn.com/stores/<shop name>/<item name>-a1b2c3
 *
 * The words are for people. The last six characters are the start of the row's
 * id, so a link still finds the right shop after a rename, and two shops with
 * the same name never open each other. Full-id links keep working.
 */

const TAIL = /(?:^|-)([0-9a-f]{6})$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function words(name: string | null | undefined): string {
  return (name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");
}

/** "black-hoodie-a1b2c3". A name with no latin letters is just the six characters. */
export function shortKey(name: string | null | undefined, id: string): string {
  if (!UUID.test(id)) return id;
  const tail = id.slice(0, 6).toLowerCase();
  const text = words(name);
  return text ? `${text}-${tail}` : tail;
}

export function isShortKey(key: string | null | undefined): key is string {
  return !!key && /^[a-z0-9-]{6,60}$/i.test(key) && !UUID.test(key) && TAIL.test(key);
}

/** First and last id a short key can mean, for a range read. Null when it is a full id. */
export function shortKeyRange(key: string | null | undefined): [string, string] | null {
  if (!isShortKey(key)) return null;
  const tail = TAIL.exec(key)![1].toLowerCase();
  return [`${tail}00-0000-0000-0000-000000000000`, `${tail}ff-ffff-ffff-ffff-ffffffffffff`];
}

export function storePath(store: { id: string; name?: string | null }): string {
  return `/stores/${shortKey(store.name, store.id)}`;
}

export function listingPath(listing: {
  id: string;
  title?: string | null;
  store_id: string;
  stores?: { name?: string | null } | null;
}): string {
  const shop = words(listing.stores?.name) || shortKey("", listing.store_id);
  return `/stores/${shop}/${shortKey(listing.title, listing.id)}`;
}

/** A full id, or a short key that carries the start of one. */
export function isStoreKey(key: string | null | undefined): boolean {
  return !!key && (UUID.test(key) || isShortKey(key));
}
