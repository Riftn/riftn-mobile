import { noteSentGift, onSentGift, onSentGiftComing, openLiveVideoStage, playSentGift, sentFromHere, sentGiftComing } from "../libs/sent-gifts";
import { freshGiftJobs, GIFT_FRESH_MS, GIFT_LAYER_READY_MS, GIFT_LAYER_RETRY_MS, giftSizeInDhb, tipperHasName } from "../libs/gift-layer";
import { DHB_PRELISTING_USD } from "../libs/subscription-pricing";
import { hidesTipMessage, playsGift, showsPaidTipsOnly } from "../libs/live-overlay/built-in";
import { roomGiftFor } from "../libs/live-chat-moments";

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

describe("a gift sent from a live's card in the feed", () => {
  const video = (shown: () => boolean) => ({ play: jest.fn(), warm: jest.fn(), shown });

  it("plays on that creator's video, not over the whole app", () => {
    const app = jest.fn();
    const offApp = onSentGift(app);
    const card = video(() => true);
    const leave = openLiveVideoStage("0xCreator", card);
    playSentGift({ amount: 10000 }, "0xcreator");
    expect(card.play).toHaveBeenCalledWith({ amount: 10000 });
    expect(app).not.toHaveBeenCalled();
    // Another creator's live on screen is not the place for it.
    playSentGift({ amount: 2000 }, "0xsomeoneelse");
    expect(app).toHaveBeenCalledTimes(1);
    expect(card.play).toHaveBeenCalledTimes(1);
    leave();
    playSentGift({ amount: 3000 }, "0xcreator");
    expect(app).toHaveBeenCalledTimes(2);
    offApp();
  });

  it("falls back to the whole app when the video has left the screen", () => {
    const app = jest.fn();
    const offApp = onSentGift(app);
    let onScreen = false;
    const card = video(() => onScreen);
    const leave = openLiveVideoStage("0xcreator", card);
    playSentGift({ amount: 1000 }, "0xcreator");
    expect(app).toHaveBeenCalledTimes(1);
    onScreen = true;
    playSentGift({ amount: 1000 }, "0xcreator");
    expect(card.play).toHaveBeenCalledTimes(1);
    leave();
    offApp();
  });

  it("gets the video's layer ready when its tip sheet opens, not the whole app's", () => {
    const app = jest.fn();
    const offApp = onSentGiftComing(app);
    const card = video(() => true);
    const leave = openLiveVideoStage("0xcreator", card);
    sentGiftComing("0xCREATOR");
    expect(card.warm).toHaveBeenCalledTimes(1);
    expect(app).not.toHaveBeenCalled();
    leave();
    sentGiftComing("0xcreator");
    expect(app).toHaveBeenCalledTimes(1);
    offApp();
  });
});

describe("the room's gifts on a live's video in the feed", () => {
  const event = (over: Record<string, unknown> = {}) => ({
    streamId: "s1",
    gift: { meta: { amount: 10000, message: "gg", selectedTier: "Box of Chocolate", transactionHash: "app:send:0xBB:M-OTHER-1", ...over } },
    user: { username: "mal", displayName: "Mal", avatarImageUrl: "https://cdn/mal.jpg", address: "0xbb" },
  });

  it("draws another viewer's gift with their name and picture", () => {
    expect(roomGiftFor(event(), "s1", sentFromHere)).toEqual({
      receipt: "app:send:0xbb:m-other-1",
      gift: { amount: 10000, message: "gg", username: "Mal", avatarImageUrl: "https://cdn/mal.jpg", address: "0xbb", selectedTier: "Box of Chocolate" },
    });
  });

  it("leaves out another live's gift, an empty one, and the one this phone sent", () => {
    expect(roomGiftFor(event(), "s2", sentFromHere)).toBeNull();
    expect(roomGiftFor(event({ amount: 0 }), "s1", sentFromHere)).toBeNull();
    noteSentGift("m-mine-7");
    expect(roomGiftFor(event({ transactionHash: "app:send:0xbb:m-mine-7" }), "s1", sentFromHere)).toBeNull();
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
