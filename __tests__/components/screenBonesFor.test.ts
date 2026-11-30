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
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({}) }));
jest.mock("../../components/skeleton/Shine", () => "Shine");

const BONES = require("../../navigation/screenBones.json") as Record<string, [number, number, number, string]>;
const FULL = require("../../navigation/screenBonesFull.json") as {
  both: Record<string, [number, number, number, string]>;
  android: Record<string, [number, number, number, string]>;
};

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
  // A page measured on iPhone that is the same page on Android keeps that layout.
  expect(screenBonesFor("Leaderboard")).toEqual(BONES.Leaderboard);
});

it("keeps the iPhone layout on iPhone and fills in the pages it never measured", () => {
  mockOS = "ios";
  const { screenBonesFor } = load();
  expect(screenBonesFor("Pricing")).toEqual(BONES.Pricing);
  for (const route of Object.keys(FULL.both)) expect(screenBonesFor(route)).toEqual(BONES[route] ?? FULL.both[route]);
  // An iPhone-only notice page with nothing measured must not borrow the whole page.
  for (const route of Object.keys(FULL.android)) if (!BONES[route]) expect(screenBonesFor(route)).toBeUndefined();
});

it("every measured layout is well formed", () => {
  for (const entry of [...Object.values(FULL.both), ...Object.values(FULL.android)]) {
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
