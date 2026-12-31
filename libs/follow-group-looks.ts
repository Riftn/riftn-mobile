/**
 * How your lists look: a colour, an icon and a cover picture per list, the same
 * preference web keeps (riftn-web lib/follow-group-looks.ts).
 *
 * Saved beside the lists as `followGroupLooks`, never inside `followGroups`: an
 * older app that saves the lists only knows their name and people, and would
 * drop anything else it finds there.
 */
import type { IconName } from "../components/ui/Icon";

export const LIST_COLORS = {
  red: "#C93A3A",
  orange: "#B9560F",
  amber: "#8A6400",
  green: "#23804A",
  teal: "#0F7678",
  blue: "#2C66C4",
  violet: "#7449C8",
  pink: "#B83878",
} as const;
export type ListColor = keyof typeof LIST_COLORS;

export const LIST_ICONS = {
  people: "Users",
  star: "Star",
  music: "Music",
  game: "Gamepad2",
  video: "Video",
  camera: "Camera",
  work: "Briefcase",
  coins: "Coins",
  gem: "Gem",
  trophy: "Trophy",
  home: "Home",
  gift: "Gift",
} as const satisfies Record<string, IconName>;
export type ListIcon = keyof typeof LIST_ICONS;

export interface ListLook {
  color?: ListColor;
  icon?: ListIcon;
  cover?: string;
}
export type ListLooks = Record<string, ListLook>;

export const LIST_LOOKS_PREF = "followGroupLooks";

export function sanitiseListLooks(value: unknown): ListLooks {
  const looks: ListLooks = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return looks;
  for (const [id, entry] of Object.entries(value).slice(0, 40)) {
    if (!id || !entry || typeof entry !== "object") continue;
    const raw = entry as Record<string, unknown>;
    const look: ListLook = {};
    if (Object.keys(LIST_COLORS).includes(raw.color as string)) look.color = raw.color as ListColor;
    if (Object.keys(LIST_ICONS).includes(raw.icon as string)) look.icon = raw.icon as ListIcon;
    if (typeof raw.cover === "string" && raw.cover.length <= 500 && /^https:\/\//i.test(raw.cover)) look.cover = raw.cover;
    if (Object.keys(look).length) looks[id] = look;
  }
  return looks;
}
