jest.mock("../../libs/storage", () => ({ storage: { getString: jest.fn(), set: jest.fn() } }));
import { GREEN_END, MODE_LEVELS, MUSIC_CEILING, levelsFor, meterPosition, parseLiveSound } from "../../libs/liveSound";

describe("live sound modes", () => {
  it("starts music lower and holds it in the green", () => {
    const music = { mode: "music" as const, ...MODE_LEVELS.music };
    expect(music.app).toBeLessThan(MODE_LEVELS.gaming.app);
    expect(levelsFor(music)).toEqual({ app: 0.45, mic: 1, appCeiling: MUSIC_CEILING });
    expect(meterPosition(MUSIC_CEILING)).toBeLessThan(GREEN_END);
  });

  it("gets louder once the slider passes the start", () => {
    const at = (app: number) => levelsFor({ mode: "music", app, mic: 1 }).appCeiling!;
    expect(at(1)).toBeGreaterThan(MUSIC_CEILING);
    expect(at(2)).toBe(1);
  });

  it("puts no limit on the other modes", () => {
    expect(levelsFor({ mode: "gaming", app: 2, mic: 1 })).toEqual({ app: 2, mic: 1 });
    expect(levelsFor(parseLiveSound(null))).toEqual({ app: 1, mic: 1 });
  });

  it("ignores saved levels it cannot read", () => {
    expect(parseLiveSound("{oops")).toEqual({ mode: null, app: 1, mic: 1 });
    expect(parseLiveSound('{"mode":"loud","app":9,"mic":"x"}')).toEqual({ mode: null, app: 2, mic: 1 });
  });
});
