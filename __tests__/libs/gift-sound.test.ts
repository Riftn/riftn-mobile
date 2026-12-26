/** The sound of a tip gift on a live: once, as loud as the player, and under the words. */
import { GIFT_TIERS } from "../../config/gift-tiers";

type Player = { uri: string; volume: number; playing: boolean; removed: boolean; end?: () => void };
const mockPlayers: Player[] = [];
jest.mock("expo-audio", () => ({
  createAudioPlayer: jest.fn((source: { uri: string }) => {
    const p: any = { uri: source.uri, volume: 1, playing: false, removed: false };
    p.play = () => { p.playing = true; };
    p.pause = () => undefined;
    p.remove = () => { p.removed = true; };
    p.addListener = (_: string, fn: (s: any) => void) => { p.end = () => fn({ didJustFinish: true }); return { remove: () => undefined }; };
    mockPlayers.push(p);
    return p;
  }),
}));
let mockTell: (on: boolean) => void = () => undefined;
jest.mock("../../libs/tipTts", () => ({ onTipReading: (fn: (on: boolean) => void) => { mockTell = fn; return () => undefined; } }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sound = require("../../libs/gift-sound") as typeof import("../../libs/gift-sound");

beforeEach(() => { sound.stopGiftSounds(); sound.dropGiftSounds(); mockTell(false); mockPlayers.length = 0; });

/** Gifts under 1,000 are silent. */
const LOUD = GIFT_TIERS.filter((tier) => !tier.small);

describe("gift sounds", () => {
  it("asks riftn.com for a file of its own for each gift", () => {
    expect(LOUD.every((tier) => tier.min >= 1000)).toBe(true);
    const urls = LOUD.map((tier) => sound.giftSoundUrl(tier.key));
    expect(new Set(urls).size).toBe(LOUD.length);
    urls.forEach((url) => expect(url).toMatch(/^https:\/\/riftn\.com\/gift-show\/sound\/\w+\.mp3\?v=\d+$/));
  });

  it("plays the one it fetched ahead, then lets it go", () => {
    sound.prepareGiftSound("crown");
    sound.playGiftSound("crown", 1);
    expect(mockPlayers).toHaveLength(1);
    expect(mockPlayers[0].playing).toBe(true);
    mockPlayers[0].end?.();
    expect(mockPlayers[0].removed).toBe(true);
  });

  it("is silent on a muted live, and stops when it is muted", () => {
    sound.playGiftSound("heart", 0);
    expect(mockPlayers).toHaveLength(0);
    sound.playGiftSound("moon", 1);
    sound.stopGiftSounds();
    expect(mockPlayers[0].removed).toBe(true);
  });

  it("drops under a tip message and comes back", () => {
    sound.playGiftSound("party", 0.5);
    mockTell(true);
    expect(mockPlayers[0].volume).toBeCloseTo(0.5 * sound.UNDER_SPEECH);
    mockTell(false);
    expect(mockPlayers[0].volume).toBe(0.5);
  });
});
