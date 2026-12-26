import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { BuyTokensDial, packMakes, stopAt } from "../../components/Wallet/BuyTokensDial";

jest.mock("dehub-jsx/jsx-runtime", () => require("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Text: "Text", Pressable: "Pressable", Image: "Image", I18nManager: { isRTL: false } }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({
  t: (key: string, options?: Record<string, unknown>) => String(options?.defaultValue ?? key).replace(/{{(\w+)}}/g, (_match, name) => String(options?.[name])),
}) }));
jest.mock("react-native-gesture-handler", () => {
  const gesture: Record<string, unknown> = {};
  for (const step of ["runOnJS", "activeOffsetX", "failOffsetY", "onUpdate", "onEnd"]) gesture[step] = () => gesture;
  return { Gesture: { Pan: () => gesture, Tap: () => gesture, Exclusive: () => gesture }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock("react-native-reanimated", () => ({
  __esModule: true, default: { View: "View" },
  useAnimatedStyle: () => ({}), useSharedValue: (value: number) => ({ value }), withTiming: (value: number) => value,
}));
jest.mock("lucide-react-native", () => ({ ChevronRight: () => null, X: () => null }));
jest.mock("../../libs/haptics", () => ({ haptic: { select: jest.fn() } }));
jest.mock("../../context/AuthContext", () => ({ useUser: () => ({ username: "ava" }) }));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ theme: "system", isMinimal: false, isLight: false }) }));
jest.mock("../../components/page/PageKit", () => ({ useKitColors: () => ({ activeBg: "#FFFFFF", activeInk: "#0B0B0C", isMinimal: false }) }));
jest.mock("../../hooks/useBadgeScale", () => ({ useBadgeScale: () => 1 }));
jest.mock("../../libs/misc", () => {
  const ladder = [["Crab", 10_000], ["Ghost Lobster", 25_000], ["Giant Tortoise", 100_000], ["Crocodile", 1_000_000], ["Dolphin", 2_000_000]]
    .map(([name, min]) => ({ name: String(name), min: Number(min) }));
  return {
    badgeImage: () => 1,
    badgeThresholds: () => ladder,
    getBadgeStanding: (held: number) => {
      const index = ladder.filter(tier => tier.min <= held).length - 1;
      return { tier: ladder[index]?.name ?? null, index, image: 1, progress: 0.2, currentThreshold: ladder[Math.max(0, index)].min,
        nextTier: ladder[index + 1]?.name ?? null, remaining: ladder[index + 1].min - held, grandfathered: false };
    },
  };
});
jest.mock("../../i18n/badge-tier-label", () => ({ useBadgeTierLabel: () => (name: string) => name }));

const packs = [1000, 5000, 10000, 25000, 50000, 100000];
let view: ReactTestRenderer;
const texts = () => view.root.findAll(node => (node.type as unknown) === "Text").map(node => [node.props.children].flat().join(""));
const show = (value: number, held: number) => {
  const on = { change: jest.fn(), buy: jest.fn() };
  act(() => {
    view = create(<BuyTokensDial packs={packs} value={value} onChange={on.change} owned={held} balance={held}
      price="$9.99" payLabel="Google Play" onPayWith={jest.fn()} onBuy={on.buy} />);
  });
  return on;
};
afterEach(() => act(() => view?.unmount()));

test("a touch lands on the nearest pack, in both reading directions", () => {
  expect(stopAt(-5, 300, 6)).toBe(0);
  expect(stopAt(121, 300, 6)).toBe(2);
  expect(stopAt(400, 300, 6)).toBe(5);
  expect(stopAt(0, 300, 6, true)).toBe(5);
  expect(stopAt(10, 0, 6)).toBe(0);
});

test("counts what a pack makes, with a short clip for the smallest", () => {
  expect(packMakes(10000)).toEqual({ seconds: 8, videos: 6, pictures: 50 });
  expect(packMakes(1000)).toEqual({ seconds: 4, videos: 1, pictures: 5 });
});

test("names the badge the pack unlocks, and moves a stop at a time", () => {
  const on = show(10000, 520);
  expect(texts()).toEqual(expect.arrayContaining(["You get the Crab badge", "14,480 more for Ghost Lobster", "Buy 10,000 Tokens for $9.99"]));
  view.root.findByProps({ accessibilityRole: "adjustable" }).props.onAccessibilityAction({ nativeEvent: { actionName: "increment" } });
  expect(on.change).toHaveBeenCalledWith(25000);
});

test("a holder past the largest pack keeps their badge", () => {
  show(10000, 1_204_500);
  expect(texts()).toEqual(expect.arrayContaining(["You keep Crocodile", "785,500 more for Dolphin"]));
});
