/**
 * The order of the badges by a profile name (Requests 0c38db9c).
 *
 * People hold and drag their badges into the order they like, the same way
 * they rearrange the menu, and can drop any of them under the name instead of
 * beside it. Everyone who opens the profile sees that order.
 *
 * Stored in the public profile `customs.badgeOrder` as one string: the badges
 * beside the name, a `|`, then the ones under it, e.g. `nft,streamer|category`.
 * Badges it doesn't name keep their default place, so a badge added later
 * still shows up. Same key and shape on the website (src/lib/badge-order.ts).
 *
 * Twin of riftn-web src/lib/badge-order.ts
 */

export const NAME_BADGE_IDS = ['nft', 'streamer', 'early', 'category'] as const;
export type NameBadgeId = (typeof NAME_BADGE_IDS)[number];

export interface BadgeLayout {
  beside: NameBadgeId[];
  under: NameBadgeId[];
}

export const BADGE_ORDER_KEY = 'badgeOrder';
/** Marks the split between "beside the name" and "under the name" in the editor's list. */
export const UNDER_NAME_MARK = 'under-name';

/** How profiles looked before anyone picked: category under the name, the rest beside it. */
export const DEFAULT_BADGE_LAYOUT: BadgeLayout = {
  beside: ['nft', 'streamer', 'early'],
  under: ['category'],
};

const isNameBadge = (id: string): id is NameBadgeId => (NAME_BADGE_IDS as readonly string[]).includes(id);

export function readBadgeLayout(customs: Record<string, unknown> | null | undefined): BadgeLayout {
  const raw = customs?.[BADGE_ORDER_KEY];
  if (typeof raw !== 'string' || !raw.trim()) return { beside: [...DEFAULT_BADGE_LAYOUT.beside], under: [...DEFAULT_BADGE_LAYOUT.under] };
  const seen = new Set<NameBadgeId>();
  const lane = (part: string | undefined) => (part ?? '').split(',').map((s) => s.trim()).filter((id): id is NameBadgeId => {
    if (!isNameBadge(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const [besidePart, underPart] = raw.split('|');
  const layout: BadgeLayout = { beside: lane(besidePart), under: lane(underPart) };
  for (const id of DEFAULT_BADGE_LAYOUT.beside) if (!seen.has(id)) layout.beside.push(id);
  for (const id of DEFAULT_BADGE_LAYOUT.under) if (!seen.has(id)) layout.under.push(id);
  return layout;
}

export function writeBadgeLayout(layout: BadgeLayout): string {
  return `${layout.beside.join(',')}|${layout.under.join(',')}`;
}

export function isDefaultBadgeLayout(layout: BadgeLayout): boolean {
  return writeBadgeLayout(layout) === writeBadgeLayout(DEFAULT_BADGE_LAYOUT);
}

/** The editor's flat list: beside badges, the "under your name" line, then the under badges. */
export function layoutToList(layout: BadgeLayout, shown: (id: NameBadgeId) => boolean): string[] {
  return [...layout.beside.filter(shown), UNDER_NAME_MARK, ...layout.under.filter(shown)];
}

/**
 * Back from the editor's list to a layout. Badges the editor didn't show (not
 * earned right now) keep the lane they had, at its end.
 */
export function listToLayout(list: string[], previous: BadgeLayout): BadgeLayout {
  const split = list.indexOf(UNDER_NAME_MARK);
  const beside = (split < 0 ? list : list.slice(0, split)).filter(isNameBadge);
  const under = (split < 0 ? [] : list.slice(split + 1)).filter(isNameBadge);
  const placed = new Set<NameBadgeId>([...beside, ...under]);
  for (const id of previous.beside) if (!placed.has(id)) beside.push(id);
  for (const id of previous.under) if (!placed.has(id)) under.push(id);
  return { beside, under };
}

/** Customs with the new order merged in (the server replaces the whole blob). */
export function customsWithBadgeLayout(
  customs: Record<string, unknown> | null | undefined,
  layout: BadgeLayout,
  categoryAsWord?: boolean,
): Record<string, string | number | boolean> {
  const next: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(customs ?? {})) {
    if (key === BADGE_ORDER_KEY) continue;
    if (key === CATEGORY_STYLE_KEY && categoryAsWord !== undefined) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') next[key] = value;
  }
  if (!isDefaultBadgeLayout(layout)) next[BADGE_ORDER_KEY] = writeBadgeLayout(layout);
  if (categoryAsWord) next[CATEGORY_STYLE_KEY] = CATEGORY_STYLE_WORD;
  return next;
}

/**
 * Creator / Business as a word (Requests 4de45632). The owner of a profile can
 * show their category as a small grey word after the name instead of the
 * glossy badge. Off by default: the badge stays for everyone else.
 * Stored as `customs.categoryStyle = "word"`; same key on web.
 */
export const CATEGORY_STYLE_KEY = 'categoryStyle';
export const CATEGORY_STYLE_WORD = 'word';

export function readCategoryAsWord(customs: Record<string, unknown> | null | undefined): boolean {
  return customs?.[CATEGORY_STYLE_KEY] === CATEGORY_STYLE_WORD;
}

/** Turning the word on puts it after the name, where a word reads best. */
export function layoutForCategoryWord(layout: BadgeLayout): BadgeLayout {
  if (!layout.under.includes('category')) return layout;
  return { beside: [...layout.beside, 'category'], under: layout.under.filter((id) => id !== 'category') };
}
