import React from "react";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { act, render } from "@testing-library/react-native";
import { Text } from "react-native";
import SheetModal from "../../components/ui/SheetModal";

jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
let mockTheme = { isMinimal: false, isLight: false };
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => mockTheme }));
jest.mock("react-native", () => ({
  View: "View", Text: "Text", Modal: "Modal",
  Platform: { OS: "android" },
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s, absoluteFill: { position: "absolute" } },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));
const mockFinish: ((done: boolean) => void)[] = [];
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: "AnimatedView" },
  useAnimatedStyle: (factory: () => unknown) => factory(),
  useSharedValue: (value: number) => jest.requireActual("react").useRef({ value }).current,
  runOnJS: (fn: unknown) => fn,
  cancelAnimation: jest.fn(),
  withTiming: (value: number, _options: unknown, finish?: (done: boolean) => void) => {
    if (finish) mockFinish.push(finish);
    return value;
  },
  Easing: { out: (fn: unknown) => fn, quad: jest.fn(), cubic: jest.fn() },
}));
jest.mock("../../components/ui/SheetBackdrop", () => ({
  plainScrim: (light: boolean, minimal: boolean) => (minimal ? "minimal" : light ? "light" : "dark"),
}));

const window = (screen: ReturnType<typeof render>) => screen.UNSAFE_queryByType("Modal" as any);
const layers = (screen: ReturnType<typeof render>) => screen.UNSAFE_getAllByType("AnimatedView" as any);

beforeEach(() => {
  mockFinish.length = 0;
  mockTheme = { isMinimal: false, isLight: false };
  jest.requireMock("react-native").Platform.OS = "android";
});

it("dims the page in place and moves only the drawer", () => {
  const screen = render(<SheetModal visible><Text>Rows</Text></SheetModal>);
  expect(window(screen)!.props).toMatchObject({ visible: true, transparent: true, animationType: "none" });
  const [veil, drawer] = layers(screen);
  expect(veil.props.style.some((s: any) => s.transform)).toBe(false);
  expect(veil.props.children.props.style[1].backgroundColor).toBe("dark");
  expect(drawer.props.style[1].transform).toBeDefined();
});

it("stays through its slide out with what it showed, then goes", () => {
  const screen = render(<SheetModal visible><Text>Rows</Text></SheetModal>);
  screen.rerender(<SheetModal visible={false}>{null}</SheetModal>);
  expect(window(screen)!.props.visible).toBe(true);
  expect(screen.getByText("Rows")).toBeTruthy();
  act(() => mockFinish[0](true));
  expect(window(screen)!.props.visible).toBe(false);
});

it("ends an old drawer at once when another one opens", () => {
  const pair = (first: boolean, second: boolean) => (
    <>
      <SheetModal visible={first}><Text>One</Text></SheetModal>
      <SheetModal visible={second}><Text>Two</Text></SheetModal>
    </>
  );
  const screen = render(pair(true, false));
  screen.rerender(pair(false, true));
  expect(screen.UNSAFE_getAllByType("Modal" as any).map((m) => m.props.visible)).toEqual([false, true]);
});

it("fades on the iPhone and leaves the page alone when asked to", () => {
  jest.requireMock("react-native").Platform.OS = "ios";
  const screen = render(<SheetModal visible dim={0}><Text>Rows</Text></SheetModal>);
  expect(window(screen)!.props.animationType).toBe("fade");
  expect(layers(screen)).toHaveLength(1);
});

// A see-through window that slides drags its own dim over the page as a grey
// block. These three are whole pages with nothing see-through in them.
const PAGES = ["components/CreatorFlow/FlowAuthor.tsx", "components/Profile/ArticleTile.tsx", "components/Profile/PostBgPicker.tsx"];
it("is what every drawer that draws its own panel uses", () => {
  const root = join(__dirname, "../..");
  const sliding = ["components", "screens"]
    .flatMap((dir) => (readdirSync(join(root, dir), { recursive: true }) as string[]).map((file) => `${dir}/${file.split("\\").join("/")}`))
    .filter((file) => file.endsWith(".tsx") && !file.includes("test"))
    .filter((file) => (readFileSync(join(root, file), "utf8").match(/<Modal\b[\s\S]*?animationType="\w+"[\s\S]{0,160}/g) ?? [])
      .some((tag) => { const head = tag.split(/>\s*\n/)[0]; return /\btransparent\b(?!=)/.test(head) && head.includes('animationType="slide"'); }));
  expect(sliding.filter((file) => !PAGES.includes(file))).toEqual([]);
});
