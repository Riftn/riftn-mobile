jest.mock("../../config/storefront", () => ({ DIGITAL_PURCHASES_ENABLED: true }));

import { isShortKey, isStoreKey, listingPath, shortKeyRange, storePath } from "../../libs/store-links";
import { parseDehubLink } from "../../libs/dehub-links";

const store = { id: "9d16ede8-d57c-4df1-9d5c-0441faff7ab8", name: "Shades & Co" };
const item = { id: "a1b2c3d4-0000-4000-8000-000000000001", title: "Black Hoodie", store_id: store.id, stores: store };

test("shop and item links carry names", () => {
  expect(storePath(store)).toBe("/stores/shades-co-9d16ed");
  expect(listingPath(item)).toBe("/stores/shades-co/black-hoodie-a1b2c3");
});

test("the end of the link finds the row", () => {
  const [lo, hi] = shortKeyRange("black-hoodie-a1b2c3")!;
  expect(lo <= item.id && item.id <= hi).toBe(true);
  expect(shortKeyRange(store.id)).toBeNull();
});

test("full ids are never read as short links", () => {
  expect(isShortKey(store.id)).toBe(false);
  expect(isStoreKey(store.id)).toBe(true);
  expect(isStoreKey("shades-co")).toBe(false);
});

test("both kinds of link open as a shop or an item", () => {
  expect(parseDehubLink("https://riftn.com" + storePath(store))).toMatchObject({ kind: "store", storeId: "shades-co-9d16ed" });
  expect(parseDehubLink("https://riftn.com" + listingPath(item) + "?ref=abc")).toMatchObject({ kind: "listing", listingId: "black-hoodie-a1b2c3" });
  expect(parseDehubLink(`https://riftn.com/app/stores/${store.id}?listing=${item.id}`)).toMatchObject({ kind: "listing", listingId: item.id });
});
