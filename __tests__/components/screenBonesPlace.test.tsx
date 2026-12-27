/** The loading shape stands where the page will: on Android a page's place is counted from under the status bar. */
import React from "react";
import { act, create } from "react-test-renderer";

let mockOS = "android";
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  Platform: { get OS() { return mockOS; } },
  StyleSheet: { absoluteFill: {}, hairlineWidth: 1, flatten: (s: unknown) => s },
  View: "View",
  useWindowDimensions: () => ({ width: 400 }),
}));
jest.mock("../../components/theme/CardFrost", () => ({ FrostAt: "FrostAt", useCardFrost: () => false }));
jest.mock("../../components/ui/NavPillSurface", () => ({ __esModule: true, default: "NavPillSurface" }));
jest.mock('../../components/ui/FeedPillSurface', () => ({ FeedPillSurface: 'FeedPillSurface', FeedPillBrackets: 'FeedPillBrackets' }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 24 }) }));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ isLight: false, isMinimal: false }) }));
jest.mock("../../theme/sceneText", () => ({ useSceneText: () => null }));

import ScreenBones from "../../components/skeleton/ScreenBones";

function topOfFirstLine(os: string, measured: [number, number, number, number]) {
  mockOS = os;
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(<ScreenBones entry={[390, 844, 0, "10,20,100,9,4,t"]} />, {
      createNodeMock: () => ({ measureInWindow: (done: (...at: number[]) => void) => done(...measured) }),
    });
  });
  return tree.root.findAll((n) => (n.type as unknown) === "View")[1].props.style.top;
}

it("a page right under the status bar", () => {
  // Android answers 0 there, iPhone the real 24: the line is 20 below the page's top on both.
  expect(topOfFirstLine("android", [0, 0, 400, 776])).toBe(20);
  expect(topOfFirstLine("ios", [0, 24, 400, 776])).toBe(20);
});

it("a page drawn from the very top keeps clear of the status bar", () => {
  expect(topOfFirstLine("android", [0, -24, 400, 800])).toBe(44);
  expect(topOfFirstLine("ios", [0, 0, 400, 800])).toBe(44);
});

it("an empty answer changes nothing", () => {
  expect(topOfFirstLine("ios", [0, 0, 0, 0])).toBe(20);
});
