/** Android fades the scroller itself, the iPhone masks it. */
import type { ComponentType, ReactNode } from "react";

const mockI18n = { isRTL: false };
let mockOS = "android";
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  StyleSheet: { create: (s: unknown) => s, absoluteFill: {} }, View: "View", ScrollView: "ScrollView",
  I18nManager: mockI18n, Platform: { get OS() { return mockOS; } },
}));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("@react-native-masked-view/masked-view", () => ({ __esModule: true, default: "MaskedView" }));

const row = (os: string, offset: number) => {
  mockOS = os;
  jest.resetModules();
  // The row asks for the system once, as it loads: React comes fresh with it.
  const { act, create } = jest.requireActual("react-test-renderer") as typeof import("react-test-renderer");
  const Row = jest.requireActual("../../components/ui/FadeEdgeRow").FadeEdgeRow as ComponentType<{ children: ReactNode }>;
  let tree!: import("react-test-renderer").ReactTestRenderer;
  act(() => { tree = create(<Row>chips</Row>); });
  const scroller = () => tree.root.findByType("ScrollView" as never);
  act(() => scroller().props.onLayout({ nativeEvent: { layout: { width: 300 } } }));
  act(() => scroller().props.onScroll({ nativeEvent: { contentOffset: { x: offset }, contentSize: { width: 600 }, layoutMeasurement: { width: 300 } } }));
  return { lengths: scroller().props.fadingEdgeLength, masks: tree.root.findAllByType("MaskedView" as never).length };
};

describe("FadeEdgeRow", () => {
  afterEach(() => { mockI18n.isRTL = false; });

  it("fades only the sides that have more", () => {
    expect(row("android", 0)).toEqual({ lengths: { start: 0, end: 24 }, masks: 0 });
    expect(row("android", 100)).toEqual({ lengths: { start: 24, end: 24 }, masks: 0 });
    expect(row("android", 300)).toEqual({ lengths: { start: 24, end: 0 }, masks: 0 });
  });
  it("counts from the right in a right-to-left app", () => {
    mockI18n.isRTL = true;
    expect(row("android", 300)).toEqual({ lengths: { start: 0, end: 24 }, masks: 0 });
  });
  it("keeps the mask on the iPhone", () => {
    expect(row("ios", 100)).toEqual({ lengths: undefined, masks: 1 });
  });
});
