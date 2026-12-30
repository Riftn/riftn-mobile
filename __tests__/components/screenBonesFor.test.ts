/**
 * Which measured layout a page's loading shell draws. Pages that are only a
 * short notice on iPhone are whole pages on Android, so Android must get the
 * whole page's layout for them and never the notice's.
 */
let mockOS = "android";
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  Platform: { get OS() { return mockOS; } },
  StyleSheet: { absoluteFill: {}, hairlineWidth: 1 },
  View: "View",
  useWindowDimensions: () => ({ width: 390 }),
}));
jest.mock("../../components/theme/CardFrost", () => ({ FrostAt: "FrostAt", useCardFrost: () => false }));
jest.mock("../../components/ui/NavPillSurface", () => ({ __esModule: true, default: "NavPillSurface" }));
jest.mock("../../components/ui/FeedPillSurface", () => ({ FeedPillSurface: "FeedPillSurface"}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({}) }));

const BONES = require("../../navigation/screenBones.json") as Record<string, [number, number, number, string]>;
const FULL = require("../../navigation/screenBonesFull.json") as {
  both: Record<string, [number, number, number, string]>;
  android: Record<string, [number, number, number, string]>;
};

const PHONE = require("../../navigation/screenBonesPhone.json") as Record<string, [string, string, string?]>;

function load() {
  let mod!: typeof import("../../components/skeleton/ScreenBones");
  jest.isolateModules(() => { mod = require("../../components/skeleton/ScreenBones"); });
  return mod;
}

const notice = (() => {
  const seen = new Map<string, number>();
  for (const entry of Object.values(BONES)) seen.set(entry[3], (seen.get(entry[3]) ?? 0) + 1);
  return [...seen].find(([, count]) => count >= 5)?.[0];
})();

it("gives Android the whole page where iPhone only has the notice", () => {
  mockOS = "android";
  const { screenBonesFor } = load();
  expect(notice).toBeTruthy();
  for (const route of Object.keys(FULL.android)) {
    const entry = screenBonesFor(route);
    expect(entry).toEqual(FULL.android[route]);
    expect(entry?.[3]).not.toBe(notice);
  }
  // A page only ever measured on iPhone keeps that layout.
  expect(screenBonesFor("Top100")).toEqual(BONES.Top100);
});

it("draws today's page, without boxes on the plain themes", () => {
  mockOS = "android";
  const { screenBonesFor } = load();
  expect(screenBonesFor("Earnings", "scene")).toEqual([390, 844, 0, PHONE.Earnings[0]]);
  expect(screenBonesFor("Earnings", "plain")).toEqual([390, 844, 0, PHONE.Earnings[1]]);
  // Panels are the glass of the themes with a live background.
  const panels = (raw: string) => raw.split(";").filter((bone) => bone.endsWith(",s")).length;
  expect(panels(PHONE.Earnings[1])).toBeLessThan(panels(PHONE.Earnings[0]));
});

it("uses plain measurements on every Legacy page and removes only Guide's search panel", () => {
  mockOS = "android";
  const { screenBonesFor } = load();
  for (const [route, looks] of Object.entries(PHONE)) {
    const plain = looks[1];
    expect(screenBonesFor(route, "plain")?.[3]).toBe(plain);
    const legacy = screenBonesFor(route, "legacy")?.[3];
    expect(legacy).toBe(route === "Guide" ? plain.replace("31,52,938,40,12,s;", "") : plain);
  }
  expect(screenBonesFor("Guide", "legacy")?.[3]).not.toContain(",s;");
  expect(screenBonesFor("Guide", "scene")?.[3]).toContain("31,50,938,40,12,s");
});

it("draws Scroller's own layout of a page, and the plain one where it has none", () => {
  mockOS = "android";
  const { screenBonesFor } = load();
  expect(PHONE.Communities[2]).toBeTruthy();
  expect(screenBonesFor("Communities", "scroller")?.[3]).toBe(PHONE.Communities[2]);
  for (const [route, looks] of Object.entries(PHONE)) {
    if (!looks[2]) expect(screenBonesFor(route, "scroller")).toEqual(screenBonesFor(route, "plain"));
  }
});

it("uses the light pill measurements where available and the plain ones elsewhere", () => {
  const { screenBonesFor } = load();
  const LIGHT = require("../../navigation/screenBonesLight.json") as Record<string, string>;
  expect(Object.keys(LIGHT).length).toBeGreaterThan(0);
  for (const [route, looks] of Object.entries(PHONE)) {
    expect(screenBonesFor(route, "light")?.[3]).toBe(LIGHT[route] ?? looks[1]);
  }
  // A layout for a page the other list does not know would never be drawn.
  for (const [route, raw] of Object.entries(LIGHT)) {
    expect(PHONE[route]).toBeDefined();
    for (const bone of raw.split(";")) expect(bone).toMatch(/^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){4},[sbti]$/);
  }
});

it("keeps the iPhone layout on iPhone and fills in the pages it never measured", () => {
  mockOS = "ios";
  const { screenBonesFor } = load();
  expect(BONES.Pricing[3]).toBe(notice);
  expect(screenBonesFor("Pricing")).toEqual(BONES.Pricing);
  expect(screenBonesFor("Earnings")?.[3]).toBe(BONES.Earnings ? BONES.Earnings[3] : PHONE.Earnings[0]);
  for (const route of Object.keys(FULL.both)) expect(screenBonesFor(route)).toEqual(BONES[route] ?? FULL.both[route]);
  // An iPhone-only notice page with nothing measured must not borrow the whole page.
  for (const route of Object.keys(FULL.android)) if (!BONES[route]) expect(screenBonesFor(route)).toBeUndefined();
});

it("every measured layout is well formed", () => {
  const phone = Object.values(PHONE).flatMap((looks) => looks.map((raw = "") => [390, 844, 0, raw] as const));
  for (const entry of [...Object.values(FULL.both), ...Object.values(FULL.android), ...phone]) {
    expect(entry).toHaveLength(4);
    expect(entry[2]).toBe(0);
    for (const bone of entry[3].split(";")) {
      const p = bone.split(",");
      expect(p).toHaveLength(6);
      expect(["t", "b", "i", "s"]).toContain(p[5]);
      for (const n of p.slice(0, 5)) expect(Number.isFinite(Number(n))).toBe(true);
    }
  }
});
