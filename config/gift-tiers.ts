/**
 * Live stream gift tiers
 * ======================
 * One ladder, shared by the picker, the tier lookup and the celebration
 * overlay.
 *
 * `name` is the wire value: GiftModal writes it into the gift record as
 * `selectedTier`, the backend broadcasts it on `streamer.tip`, and both this
 * app and dehubweb read it back to decide which celebration to play. Changing
 * a name silently downgrades every cross-platform gift to its amount, so
 * these strings match src/lib/live/gift-tiers.ts on web exactly.
 *
 * The display copy in components/Tip/GiftModal.tsx (description)
 * hangs off the same mins and names — keep the two in step.
 */
/** The small gifts, 100 to 900: an icon that flies up from the heart button instead of a show on the screen. */
export type SmallGiftKey = "rose" | "wave" | "star" | "maple" | "earth" | "planet" | "clover" | "posy" | "rocket";

export type TipTierKey =
  | SmallGiftKey
  | "ultimate"
  | "gold10"
  | "nice"
  | "iceOut"
  | "moon"
  | "smokeOut"
  | "party"
  | "supercar"
  | "spartans"
  | "magicRing"
  | "champagne"
  | "crown"
  | "bouquet"
  | "chocolate"
  | "applause"
  | "applesauce"
  | "heart";

export interface GiftTierSpec {
  key: TipTierKey;
  /** Lowest DHB amount that buys this tier. */
  min: number;
  /** The wire name. Matched by web — not translated. */
  name: string;
  /** The character that floats up the bottom-right corner. */
  emoji: string;
  /** How long the celebration holds the screen. */
  durationMs: number;
  /** One icon that climbs from the heart button. Never takes the screen, never waits for another gift. */
  small?: boolean;
}

const small = (key: SmallGiftKey, min: number, name: string, emoji: string, durationMs = 3780): GiftTierSpec =>
  ({ key, min, name, emoji, durationMs, small: true });

/** Richest first, so the first match on an amount is the right tier. */
export const GIFT_TIERS: readonly GiftTierSpec[] = [
  { key: "ultimate", min: 1_000_000, name: "Ultimate Celebration", emoji: "🏆", durationMs: 12000 },
  { key: "gold10", min: 750_000, name: "Golden Screen", emoji: "🪙", durationMs: 10000 },
  { key: "nice", min: 690_000, name: "Nice", emoji: "💋", durationMs: 8000 },
  { key: "iceOut", min: 600_000, name: "Ice Out", emoji: "💎", durationMs: 8000 },
  { key: "moon", min: 500_000, name: "To the Moon", emoji: "🚀", durationMs: 8500 },
  { key: "smokeOut", min: 420_000, name: "Smoke Out", emoji: "💨", durationMs: 8000 },
  { key: "party", min: 300_000, name: "Party Celebration", emoji: "🎉", durationMs: 5000 },
  { key: "supercar", min: 250_000, name: "Supercar", emoji: "🏎️", durationMs: 7000 },
  { key: "spartans", min: 200_000, name: "Spartans Army", emoji: "🛡️", durationMs: 4500 },
  { key: "magicRing", min: 100_000, name: "Magic Ring", emoji: "💍", durationMs: 3500 },
  { key: "champagne", min: 75_000, name: "Champagne", emoji: "🍾", durationMs: 6500 },
  { key: "crown", min: 50_000, name: "Crown", emoji: "👑", durationMs: 3200 },
  { key: "bouquet", min: 25_000, name: "Bouquet of Flowers", emoji: "💐", durationMs: 3000 },
  { key: "chocolate", min: 10_000, name: "Box of Chocolate", emoji: "🍫", durationMs: 2800 },
  { key: "applause", min: 2_000, name: "Applause", emoji: "👏", durationMs: 3780 },
  { key: "applesauce", min: 1_500, name: "AppleSauce", emoji: "🍎", durationMs: 3600 },
  { key: "heart", min: 1_000, name: "Love Heart", emoji: "❤️", durationMs: 2400 },
  small("rocket", 900, "Rockets", "🚀", 2800),
  // Was a small bouquet until the 25,000 one made two of them; the key stays so sent gifts still match.
  small("posy", 800, "Butterfly", "🦋"),
  small("clover", 700, "Clovers", "🍀"),
  small("planet", 600, "Planets", "🪐"),
  small("earth", 500, "Earth", "🌍"),
  small("maple", 400, "Maple Leaves", "🍁"),
  small("star", 300, "Stars", "⭐"),
  small("wave", 200, "Waves", "🌊"),
  small("rose", 100, "Roses", "🌹"),
] as const;

/** The floor: a gift below the ladder still plays something. */
export const BASE_GIFT_TIER = GIFT_TIERS[GIFT_TIERS.length - 1];

export const tierFromAmount = (amount: number): GiftTierSpec => {
  const amt = Number(amount) || 0;
  return GIFT_TIERS.find((t) => t.key !== "applesauce" && amt >= t.min) ?? BASE_GIFT_TIER;
};

export const tierByKey = (key: TipTierKey): GiftTierSpec =>
  GIFT_TIERS.find((t) => t.key === key) ?? BASE_GIFT_TIER;

/** Only a deliberate pick changes the gift on a 1,500-token tip. */
export const pickedTier = (amount: number, apple: boolean): GiftTierSpec =>
  apple && amount === 1_500 ? tierByKey("applesauce") : tierFromAmount(amount);

/** Names a gift was sold under before, which older records and apps not yet updated still send. */
const EARLIER_NAMES: Record<string, string> = {
  "Golden Screen (10s)": "Golden Screen",
  Bouquet: "Butterfly",
};

/**
 * What a gift record says it bought.
 *
 * The name wins when we recognise it — it is what the sender picked and paid
 * for. The amount is the fallback, for older records and any producer that
 * does not send a tier.
 */
export const tierFromGift = (gift?: {
  amount?: number | string;
  selectedTier?: string;
}): GiftTierSpec => {
  const name = gift?.selectedTier
    ? (EARLIER_NAMES[gift.selectedTier] ?? gift.selectedTier)
    : undefined;
  const named = name ? GIFT_TIERS.find((t) => t.name === name) : undefined;
  return named ?? tierFromAmount(Number(gift?.amount) || 0);
};
