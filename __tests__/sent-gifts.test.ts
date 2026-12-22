import { noteSentGift, onSentGift, onSentGiftComing, playSentGift, sentFromHere, sentGiftComing } from "../libs/sent-gifts";
import { freshGiftJobs, GIFT_FRESH_MS, GIFT_LAYER_READY_MS, GIFT_LAYER_RETRY_MS, giftSizeInDhb, tipperHasName } from "../libs/gift-layer";
import { DHB_PRELISTING_USD } from "../libs/subscription-pricing";
import { hidesTipMessage, playsGift, showsPaidTipsOnly } from "../libs/live-overlay/built-in";

const overlay = (settings: Record<string, unknown>, renderIn: "app" | "video" = "app", alertsPaused = false) => ({
  renderIn,
  controls: { alertsPaused, soundsMuted: false, readAloudMuted: false },
  widgets: [{ id: "1", kind: "tip_alert", enabled: true, settings }],
}) as any;

describe("tips sent from this phone", () => {
  it("knows its own receipt before the request answers, and nobody else's", () => {
    noteSentGift("m-ABC-1");
    expect(sentFromHere("app:send:0xme:m-abc-1")).toBe(true);
    expect(sentFromHere("app:send:0xme:m-abc-2")).toBe(false);
    expect(sentFromHere(undefined)).toBe(false);
  });

  it("plays on the stage in front only, then on the one behind it", () => {
    const root = jest.fn();
    const stories = jest.fn();
    const offRoot = onSentGift(root);
    const offStories = onSentGift(stories);
    playSentGift({ amount: 10000 });
    expect(stories).toHaveBeenCalledTimes(1);
    expect(root).not.toHaveBeenCalled();
    offStories();
    playSentGift({ amount: 10000 });
    expect(root).toHaveBeenCalledTimes(1);
    offRoot();
    expect(() => playSentGift({ amount: 1 })).not.toThrow();
  });
});

describe("getting the gift layer up", () => {
  it("warms the stage in front when a live's tip sheet opens", () => {
    const root = jest.fn();
    const stories = jest.fn();
    const offRoot = onSentGiftComing(root);
    const offStories = onSentGiftComing(stories);
    sentGiftComing();
    expect(stories).toHaveBeenCalledTimes(1);
    expect(root).not.toHaveBeenCalled();
    offStories();
    sentGiftComing();
    expect(root).toHaveBeenCalledTimes(1);
    offRoot();
    expect(() => sentGiftComing()).not.toThrow();
  });

  it("plays a gift that waited a little for the layer, and lets a stale one go", () => {
    const now = 100_000;
    const jobs = [
      { key: "heart", at: now - GIFT_FRESH_MS - 1 },
      { key: "crown", at: now - 3000 },
      { key: "ultimate", at: now },
    ];
    expect(freshGiftJobs(jobs, now).map((job) => job.key)).toEqual(["crown", "ultimate"]);
  });

  it("tries again a couple of times, quickly, before it waits for the next gift", () => {
    expect(GIFT_LAYER_RETRY_MS.length).toBeGreaterThanOrEqual(2);
    expect(Math.max(...GIFT_LAYER_RETRY_MS)).toBeLessThanOrEqual(5000);
    // A gift still waiting when the last try gives up has not gone stale unseen.
    expect(GIFT_LAYER_READY_MS).toBeLessThan(GIFT_FRESH_MS);
  });
});

describe("whether a tip plays its full gift", () => {
  it("plays with no overlay, and whatever OBS burned into the video", () => {
    expect(playsGift(undefined, 1000)).toBe(true);
    expect(playsGift(overlay({ style: "celebration" }, "video"), 1000)).toBe(true);
    expect(playsGift(overlay({ style: "banner" }, "video"), 1000)).toBe(true);
  });

  it("gives way to a banner drawn in the app, and to paused alerts", () => {
    expect(playsGift(overlay({ style: "banner" }), 1000, true)).toBe(false);
    expect(playsGift(overlay({}, "video", true), 1000, true)).toBe(false);
  });

  it("keeps the creator's smallest alert for everyone but the sender", () => {
    expect(playsGift(overlay({ minAmount: 5000 }), 1000)).toBe(false);
    expect(playsGift(overlay({ minAmount: 5000 }), 1000, true)).toBe(true);
  });

  it("reads the paid-only and no-message settings", () => {
    expect(showsPaidTipsOnly(overlay({ confirmedOnly: true }))).toBe(true);
    expect(hidesTipMessage(overlay({ showMessage: false }))).toBe(true);
    expect(hidesTipMessage(undefined)).toBe(false);
  });
});

describe("a gift paid in USDC or USDT", () => {
  it("is known as this phone's own by its transaction", () => {
    const hash = `0x${"AB".repeat(32)}`;
    noteSentGift(hash);
    expect(sentFromHere(hash.toLowerCase())).toBe(true);
    expect(sentFromHere(`0x${"cd".repeat(32)}`)).toBe(false);
  });

  it("plays at the size its dollars buy, at the app's own rate", () => {
    expect(giftSizeInDhb(10, true)).toBe(Math.round(10 / DHB_PRELISTING_USD));
    expect(giftSizeInDhb(10, true)).toBe(10_000);
    expect(giftSizeInDhb(0.1, true)).toBe(100);
    expect(giftSizeInDhb(5000, false)).toBe(5000);
  });
});

describe("the face on a tip", () => {
  it("is the sender's own, by name, and never a wallet", () => {
    expect(tipperHasName("kai")).toBe(true);
    expect(tipperHasName("  ")).toBe(false);
    expect(tipperHasName(undefined)).toBe(false);
    expect(tipperHasName("0x12ab…9f")).toBe(false);
  });
});
