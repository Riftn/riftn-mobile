import { noteSentGift, onSentGift, playSentGift, sentFromHere } from "../libs/sent-gifts";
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
