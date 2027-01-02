import { GIFT_TIERS } from "../config/gift-tiers";
import { flyGiftToPost, gemOnScreen, giftPicture, measureGem, onPostGift, openPostGem, wearPostGift, type PostGiftFlight } from "../libs/post-gifts";
import { storage } from "../libs/storage";

const SCREEN = { width: 390, height: 800 };
const view = (x: number, y: number, w = 24, h = 24) => measureGem(() => ({ measureInWindow: (done) => done(x, y, w, h) }));
const kept = () => new Map<string, string>(JSON.parse(storage.getString("post-gifts") ?? "[]"));

describe("a gift sent to a post", () => {
  it("has a picture of its own for every gift", () => {
    const all = GIFT_TIERS.map((tier) => giftPicture(tier.key));
    expect(new Set(all).size).toBe(GIFT_TIERS.length);
    const jar = giftPicture("applesauce");
    expect(jar).toBe("https://riftn.com/gift-show/clear/applesauce.png?v=2");
    for (const uri of all.filter(url => url !== jar)) expect(uri).toMatch(/^https:\/\/riftn\.com\/gift-show\/(small|art)\/\w+\.webp\?v=\d+$/);
  });

  it("lands in the diamond on screen, the newest when there are two", async () => {
    const leave = [
      openPostGem("9", { light: false, measure: view(20, 300) }),
      openPostGem("9", { light: true, measure: view(20, 500) }),
      openPostGem("9", { light: false, measure: view(20, 5000) }),
    ];
    expect((await gemOnScreen("9", SCREEN))?.light).toBe(true);
    leave.forEach((go) => go());
    expect(await gemOnScreen("9", SCREEN)).toBeNull();
  });

  it("gives up on a view that never answers", async () => {
    const leave = openPostGem("10", { light: false, measure: measureGem(() => ({ measureInWindow: () => undefined })) });
    expect(await gemOnScreen("10", SCREEN)).toBeNull();
    leave();
  });

  it("counts the tip once, as it lands, with the gift already in place", () => {
    const gem = { light: false, measure: view(20, 300) };
    const flights: PostGiftFlight[] = [];
    const off = onPostGift({ warm: () => undefined, fly: (f) => flights.push(f) });
    const told = jest.fn(() => expect(kept().get("11")).toBe("rose"));
    flyGiftToPost("11", "rose", gem, told);
    expect(told).not.toHaveBeenCalled();
    flights[0].onLand();
    flights[0].onLand();
    expect(told).toHaveBeenCalledTimes(1);
    off();
    // With nowhere to fly the tip is still counted.
    const late = jest.fn();
    flyGiftToPost("12", "crown", gem, late);
    expect(late).toHaveBeenCalledTimes(1);
  });

  it("keeps the last gift of each post", () => {
    wearPostGift("5", "rose");
    wearPostGift("5", "crown");
    expect(kept().get("5")).toBe("crown");
  });
});
