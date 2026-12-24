import AsyncStorage from "@react-native-async-storage/async-storage";
import { christmasIntroSeenOnAccount, christmasIntroSeenValue } from "../../libs/christmasIntro";
import { christmasIntroStartedAt, claimChristmasIntroOnce, setChristmasAccountCustoms } from "./christmasSeen";

// One module instance, like one app open: the account case runs before a play.
describe("Christmas intro once per person", () => {
  const dec = new Date(2026, 11, 16, 10);

  beforeEach(async () => {
    await AsyncStorage.removeItem("riftn.xmasIntroSeen");
    setChristmasAccountCustoms(undefined);
  });

  it("skips on a new phone when the account has seen it this season", async () => {
    setChristmasAccountCustoms({ xmasIntroSeen: "2026" });
    expect(await claimChristmasIntroOnce(dec)).toBe(false);
    expect(christmasIntroStartedAt()).toBe(0);
    expect(await AsyncStorage.getItem("riftn.xmasIntroSeen")).toBe("2026");
  });

  it("plays on the first open only, marking the phone the moment it starts", async () => {
    expect(await claimChristmasIntroOnce(dec)).toBe(true);
    expect(await AsyncStorage.getItem("riftn.xmasIntroSeen")).toBe("2026");
    expect(await claimChristmasIntroOnce(dec)).toBe(false);
  });

  it("counts a mark for this season only", () => {
    expect(christmasIntroSeenValue("2026", dec)).toBe(true);
    expect(christmasIntroSeenValue("2026", new Date(2027, 11, 2))).toBe(false);
    expect(christmasIntroSeenOnAccount({ xmasIntroSeen: "2026" }, dec)).toBe(true);
    expect(christmasIntroSeenOnAccount(undefined, dec)).toBe(false);
  });
});
