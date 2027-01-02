/**
 * The gift ladder is a cross-platform contract, not a local constant.
 *
 * `selectedTier` travels from whichever client sent the gift, through the
 * backend's gift record, out over the `streamer.tip` broadcast, and into the
 * other client's celebration. The match is on the English name, so a rename
 * here silently downgrades every gift from a browser to a Love Heart. The
 * expected names below are copied from dehubweb's src/lib/live/gift-tiers.ts.
 */
import {
  GIFT_TIERS,
  tierByKey,
  pickedTier,
  tierFromAmount,
  tierFromGift,
} from "../config/gift-tiers";

/** key, min, wire name — as web has it. */
const WEB_LADDER: Array<[string, number, string]> = [
  ["ultimate", 1_000_000, "Ultimate Celebration"],
  ["gold10", 750_000, "Golden Screen"],
  ["nice", 690_000, "Nice"],
  ["iceOut", 600_000, "Ice Out"],
  ["moon", 500_000, "To the Moon"],
  ["smokeOut", 420_000, "Smoke Out"],
  ["party", 300_000, "Party Celebration"],
  ["supercar", 250_000, "Supercar"],
  ["spartans", 200_000, "Spartans Army"],
  ["magicRing", 100_000, "Magic Ring"],
  ["champagne", 75_000, "Champagne"],
  ["crown", 50_000, "Crown"],
  ["bouquet", 25_000, "Bouquet of Flowers"],
  ["chocolate", 10_000, "Box of Chocolate"],
  ["applause", 2_000, "Applause"],
  ["applesauce", 1_500, "AppleSauce"],
  ["heart", 1_000, "Love Heart"],
  ["rocket", 900, "Rockets"],
  ["posy", 800, "Butterfly"],
  ["clover", 700, "Clovers"],
  ["planet", 600, "Planets"],
  ["earth", 500, "Earth"],
  ["maple", 400, "Maple Leaves"],
  ["star", 300, "Stars"],
  ["wave", 200, "Waves"],
  ["rose", 100, "Roses"],
];

describe("gift tiers", () => {
  it("matches the web ladder key for key, amount for amount, name for name", () => {
    expect(GIFT_TIERS.map((t) => [t.key, t.min, t.name])).toEqual(WEB_LADDER);
  });

  it("keeps the clover at 700, and an applause sent while it cost 700", () => {
    expect(tierFromGift({ amount: 700, selectedTier: "Clovers" }).key).toBe("clover");
    expect(tierFromGift({ amount: 700, selectedTier: "Applause" }).key).toBe("applause");
  });

  it("puts an amount on the rung it bought", () => {
    expect(pickedTier(1_500, true).name).toBe("AppleSauce");
    expect(pickedTier(1_500, false).key).toBe("heart");
    expect(pickedTier(1_499, true).key).toBe("heart");
    expect(tierFromGift({ amount: 1_500 }).key).toBe("heart");
    expect(tierFromGift({ amount: 1_500, selectedTier: "AppleSauce" }).key).toBe("applesauce");
    expect(tierFromAmount(1_999).key).toBe("heart");
    expect(tierFromAmount(9_999).key).toBe("applause");
    expect(tierFromAmount(10_000).key).toBe("chocolate");
    expect(tierFromAmount(75_000).key).toBe("champagne");
    expect(tierFromAmount(250_000).key).toBe("supercar");
    expect(tierFromAmount(419_999).key).toBe("party");
    expect(tierFromAmount(499_999).key).toBe("smokeOut");
    expect(tierFromAmount(600_000).key).toBe("iceOut");
    expect(tierFromAmount(690_000).key).toBe("nice");
    expect(tierFromAmount(500_000).key).toBe("moon");
    expect(tierFromAmount(2_000_000).key).toBe("ultimate");
  });

  it("still celebrates a gift below the bottom rung", () => {
    expect(tierFromAmount(1).key).toBe("rose");
    expect(tierFromAmount(0).key).toBe("rose");
  });

  it("flies one icon for each step from 100 to 900", () => {
    expect(GIFT_TIERS.filter((t) => t.small).map((t) => t.min)).toEqual([900, 800, 700, 600, 500, 400, 300, 200, 100]);
    expect(tierFromAmount(999).key).toBe("rocket");
    // The butterfly was a small bouquet once: a gift sent under that name is still it, not the big bouquet.
    expect(tierFromGift({ selectedTier: "Bouquet" }).key).toBe("posy");
    expect(tierFromGift({ selectedTier: "Butterfly" }).key).toBe("posy");
    expect(tierFromGift({ selectedTier: "Bouquet of Flowers" }).key).toBe("bouquet");
  });

  it("trusts the tier the sender paid for over the amount", () => {
    // The reason this exists: web sends arbitrary amounts, so 900,000
    // bought as a Golden Screen must play as one instead of following the amount.
    expect(
      tierFromGift({ amount: 900_000, selectedTier: "Golden Screen" }).key,
    ).toBe("gold10");
  });

  it("still knows a gift by the name it was sold under before", () => {
    expect(
      tierFromGift({ amount: 900_000, selectedTier: "Golden Screen (10s)" }).key,
    ).toBe("gold10");
    // The gift this name belonged to is gone: its amount decides.
    expect(
      tierFromGift({ amount: 500_000, selectedTier: "Golden Screen (3s)" }).key,
    ).toBe("moon");
  });

  it("falls back to the amount when the record carries no tier", () => {
    expect(tierFromGift({ amount: 300_000 }).key).toBe("party");
    expect(tierFromGift({ amount: 60_000, selectedTier: "Nonsense" }).key).toBe("crown");
    expect(tierFromGift(undefined).key).toBe("rose");
  });

  it("gives every tier an emoji and a non-zero duration", () => {
    for (const tier of GIFT_TIERS) {
      expect(tier.emoji.length).toBeGreaterThan(0);
      expect(tier.durationMs).toBeGreaterThan(0);
      expect(tierByKey(tier.key)).toBe(tier);
    }
  });
});

describe("live gift sheet shows the ladder", () => {
  const fs = require("fs");
  const path = require("path");
  const read = (p: string) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");

  it("the Tokens gift sheet on a live opens with one tile per celebration", () => {
    expect(read("components/VideoPlayer/LiveStreamPlayer.tsx")).toMatch(/<GlassTipSheet[\s\S]{0,600}\bgiftTiers\b/);
    const sheet = read("components/Tip/GlassTipSheet.tsx");
    expect(sheet).toMatch(/GIFT_LADDER\.map/);
    expect(sheet).toMatch(/tier\.emoji/);
  });
});
