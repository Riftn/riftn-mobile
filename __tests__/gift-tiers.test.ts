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
  tierFromAmount,
  tierFromGift,
} from "../config/gift-tiers";

/** key, min, wire name — as web has it. */
const WEB_LADDER: Array<[string, number, string]> = [
  ["ultimate", 1_000_000, "Ultimate Celebration"],
  ["gold10", 750_000, "Golden Screen (10s)"],
  ["nice", 690_000, "Nice"],
  ["iceOut", 600_000, "Ice Out"],
  ["gold3", 500_000, "Golden Screen (3s)"],
  ["smokeOut", 420_000, "Smoke Out"],
  ["party", 300_000, "Party Celebration"],
  ["supercar", 250_000, "Supercar"],
  ["spartans", 200_000, "Spartans Army"],
  ["magicRing", 100_000, "Magic Ring"],
  ["champagne", 75_000, "Champagne"],
  ["crown", 50_000, "Crown"],
  ["bouquet", 25_000, "Bouquet of Flowers"],
  ["chocolate", 10_000, "Box of Chocolate"],
  ["heart", 1_000, "Love Heart"],
];

describe("gift tiers", () => {
  it("matches the web ladder key for key, amount for amount, name for name", () => {
    expect(GIFT_TIERS.map((t) => [t.key, t.min, t.name])).toEqual(WEB_LADDER);
  });

  it("puts an amount on the rung it bought", () => {
    expect(tierFromAmount(9_999).key).toBe("heart");
    expect(tierFromAmount(10_000).key).toBe("chocolate");
    expect(tierFromAmount(75_000).key).toBe("champagne");
    expect(tierFromAmount(250_000).key).toBe("supercar");
    expect(tierFromAmount(419_999).key).toBe("party");
    expect(tierFromAmount(499_999).key).toBe("smokeOut");
    expect(tierFromAmount(600_000).key).toBe("iceOut");
    expect(tierFromAmount(690_000).key).toBe("nice");
    expect(tierFromAmount(500_000).key).toBe("gold3");
    expect(tierFromAmount(2_000_000).key).toBe("ultimate");
  });

  it("still celebrates a gift below the bottom rung", () => {
    expect(tierFromAmount(1).key).toBe("heart");
    expect(tierFromAmount(0).key).toBe("heart");
  });

  it("trusts the tier the sender paid for over the amount", () => {
    // The reason this exists: web sends arbitrary amounts, so 600,000 DHB
    // bought as a Golden Screen must play as one instead of rounding down.
    expect(
      tierFromGift({ amount: 600_000, selectedTier: "Golden Screen (3s)" }).key,
    ).toBe("gold3");
  });

  it("falls back to the amount when the record carries no tier", () => {
    expect(tierFromGift({ amount: 300_000 }).key).toBe("party");
    expect(tierFromGift({ amount: 60_000, selectedTier: "Nonsense" }).key).toBe("crown");
    expect(tierFromGift(undefined).key).toBe("heart");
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
