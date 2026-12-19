/**
 * The menu drawer's default groups. Same groups and order as riftn-web
 * src/components/app/navigation/menu-groups.ts, keyed here by the drawer's
 * label keys. A row no group names still shows, at the end of the last group,
 * so a new page can never fall out of the menu (__tests__/libs/menuGroups.test.ts).
 */
import { IS_APP_STORE_BUILD } from "../config/storefront";

export type MenuGroupId = "favorites" | "main" | "create" | "discover" | "money" | "riftn";
/** A group pages can live in by default or be moved to (not Favorites, which only copies). */
export type HomeMenuGroupId = Exclude<MenuGroupId, "favorites">;

export interface MenuGroupDef {
  id: MenuGroupId;
  labelKey: string;
  fallback: string;
  keys: readonly string[];
}

const BASE_MENU_GROUPS: readonly (MenuGroupDef & { id: HomeMenuGroupId })[] = [
  { id: "main", labelKey: "nav.groups.main", fallback: "Main", keys: ["nav.profile", "nav.explore", "nav.notifications", "nav.messages", "nav.communities", "nav.bookmarks", "nav.assistant", "nav.wallet", "nav.settings"] },
  { id: "create", labelKey: "nav.groups.create", fallback: "Create", keys: ["myFiles.title", "books.navTile", "commandCentre.creator", "creator.editor", "nav.stages", "nav.tv", "nav.music", "nav.command", "nav.converter", "nav.migrate", "creatorPacks.title"] },
  { id: "discover", labelKey: "nav.groups.discover", fallback: "Discover", keys: ["network.friends", "nav.events", "nav.arcade", "nav.playcoins", "miniApps.store.title", "nav.leaderboard", "nav.stats", "nav.agents", "nav.creators"] },
  { id: "money", labelKey: "nav.groups.money", fallback: "Money", keys: ["nav.earnings", "nav.staking", "nav.superpowers", "nav.nfts", "screens.usernames", "screens.accounts", "screens.work", "nav.affiliate", "ads.advertiseTitle", "nav.ads", "screens.stores"] },
  { id: "riftn", labelKey: "nav.groups.riftn", fallback: "Riftn", keys: ["nav.jackpot", "nav.featureRequests", "stats.feedback.title", "nav.governance", "nav.moderation", "nav.dao", "nav.careers", "nav.guide", "nav.glossary", "comparison.title", "nav.docs", "nav.blog", "nav.connectAi"] },
];

/**
 * The iPhone (App Store) build hides most of Money's crypto pages, which left
 * Superpowers alone there. Play coins and Emoji packs move into Money on
 * iPhone so it has more to open; Android and the website keep them where they
 * are. Moving one by hand still works: this only changes the default group.
 */
export const STOREFRONT_MONEY_KEYS: readonly string[] = ["nav.playcoins", "creatorPacks.title"];

export function menuGroupsFor(appStore: boolean): readonly (MenuGroupDef & { id: HomeMenuGroupId })[] {
  if (!appStore) return BASE_MENU_GROUPS;
  return BASE_MENU_GROUPS.map((group) =>
    group.id === "money"
      ? { ...group, keys: [...group.keys, ...STOREFRONT_MONEY_KEYS] }
      : { ...group, keys: group.keys.filter((key) => !STOREFRONT_MONEY_KEYS.includes(key)) },
  );
}

export const MENU_GROUPS = menuGroupsFor(IS_APP_STORE_BUILD);

/** Never in a group (Home is a bottom tab; it only shows in the search). */
export const MENU_UNGROUPED = new Set(["nav.home"]);

/**
 * Rows that are off by default: no tile in their group until the person adds
 * them (Edit favorites, or moved to a group). The search still finds them.
 *
 * Empty on purpose: NFTs & Fractions, Usernames and Accounts are on by
 * default, side by side in Money, so Reset brings them back instead of
 * hiding them (Requests e7e520d0).
 * Same list on riftn-web (menu-groups.ts).
 */
export const MENU_OFF_BY_DEFAULT: ReadonlySet<string> = new Set<string>();

export interface MenuGroup<T> extends MenuGroupDef {
  items: T[];
  /** Off-by-default rows that belong here: listed in Edit favorites only. */
  extras?: T[];
}

/** The group a row sits in by default, if any. */
export function defaultMenuGroupOf(labelKey: string): HomeMenuGroupId | null {
  return MENU_GROUPS.find((def) => def.keys.includes(labelKey))?.id ?? null;
}

/**
 * The Favorites tab (libs/menuFavorites), first in the Tabs layout: the
 * starred rows in the person's own order. Shown even when empty, with a hint.
 */
export function favoritesGroup<T extends { labelKey: string }>(
  items: readonly T[],
  favoriteIds: readonly string[],
  idOf: (labelKey: string) => string = (k) => k,
): MenuGroup<T> {
  const byId = new Map(items.map((item) => [idOf(item.labelKey), item]));
  return {
    id: "favorites",
    labelKey: "nav.groups.favorites",
    fallback: "Favorites",
    keys: [],
    items: favoriteIds.map((id) => byId.get(id)).filter((item): item is T => !!item),
  };
}

/**
 * Sort the visible rows into the groups, each in its default order; empty
 * groups drop. Rows the person moved to another group (libs/menuGroupMoves,
 * keyed by `idOf`) go to the end of that group instead.
 */
export function groupMenuItems<T extends { labelKey: string }>(
  items: readonly T[],
  moves: Readonly<Record<string, MenuGroupId>> = {},
  idOf: (labelKey: string) => string = (k) => k,
): MenuGroup<T>[] {
  const byKey = new Map(items.map((item) => [item.labelKey, item]));
  const movedTo = (key: string) => moves[idOf(key)];
  const placed = new Set<string>(MENU_UNGROUPED);
  const groups = MENU_GROUPS.map((def) => {
    const groupItems: T[] = [];
    const extras: T[] = [];
    for (const key of def.keys) {
      const item = byKey.get(key);
      if (!item) continue;
      const target = movedTo(key);
      if (target && target !== def.id) continue;
      if (!target && MENU_OFF_BY_DEFAULT.has(key)) { extras.push(item); placed.add(key); continue; }
      groupItems.push(item); placed.add(key);
    }
    return extras.length ? { ...def, items: groupItems, extras } : { ...def, items: groupItems };
  });
  for (const item of items) {
    if (placed.has(item.labelKey)) continue;
    const target = movedTo(item.labelKey);
    const group = target ? groups.find((g) => g.id === target) : undefined;
    if (group) { group.items.push(item); placed.add(item.labelKey); }
  }
  const leftovers = items.filter((item) => !placed.has(item.labelKey));
  if (leftovers.length) groups[groups.length - 1].items.push(...leftovers);
  return groups.filter((group) => group.items.length > 0);
}
