import React from "react";
import { render } from "@testing-library/react-native";
import LiveViewerChat from "../../components/LiveViewer/LiveViewerChat";
import { StreamActivityType } from "../../services/enums/livestream.enum";

const mockDrawn: string[] = [];
const mockFades: number[] = [];
let mockHidden = false;

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => {
  const React = jest.requireActual("react");
  return {
    View: "View", Text: "Text", Pressable: "Pressable", TouchableOpacity: "TouchableOpacity",
    StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s }, Platform: { OS: "android", select: (o: any) => o.android },
    FlatList: React.forwardRef(({ data, renderItem, keyExtractor }: any, _ref: unknown) => mockHidden ? null
      : data.map((item: any, index: number) => React.createElement(React.Fragment, { key: keyExtractor(item, index) }, renderItem({ item, index })))),
  };
});
jest.mock("react-native-reanimated", () => {
  const React = jest.requireActual("react");
  return {
    __esModule: true, default: { View: "Animated.View" },
    useSharedValue: (value: number) => React.useRef({ value }).current,
    useAnimatedStyle: () => ({}),
    withTiming: (to: number) => { mockFades.push(to); return to; },
    withSpring: (to: number) => { mockFades.push(to); return to; },
    withDelay: (_: number, to: number) => to,
  };
});
jest.mock("react-native-gesture-handler", () => ({ GestureDetector: ({ children }: any) => children, Gesture: { Native: () => ({ enabled() { return this; }, disallowInterruption() { return this; } }) } }));
jest.mock("@react-native-masked-view/masked-view", () => ({ __esModule: true, default: ({ children }: any) => children }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
jest.mock("expo-image", () => ({ Image: "Image" }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }) }));
jest.mock("../../i18n/copy", () => ({ translateCopy: (key: string) => key }));
jest.mock("../../hooks/useTranslation", () => ({ useTranslation: () => ({}) }));
jest.mock("../../hooks/usePersonName", () => ({ usePersonName: () => "Ann" }));
jest.mock("../../context/UserProfileSheetContext", () => {
  const value = { showUserProfile: () => undefined };
  return { useUserProfileSheet: () => value };
});
jest.mock("../../libs/misc", () => ({ getAvatarUrl: () => "", getBadgeUrlFor: () => null, getInlineBadgeOpticalStyle: () => ({}) }));
jest.mock("../../components/common/Avatar", () => "Avatar");
jest.mock("../../components/common/BadgeArtwork", () => "BadgeArtwork");
jest.mock("../../components/common/DhbCoin", () => ({ DhbCoin: "DhbCoin" }));
jest.mock("../../components/common/ViewerChrome", () => ({ TEXT_SHADOW: {} }));
jest.mock("../../components/common/EmojiText", () => ({ expandEmojiTokens: (text: string) => text }));
jest.mock("../../components/common/LinkEmoji", () => ({ renderLinkEmojis: (text: string) => { mockDrawn.push(text); return text; } }));
jest.mock("../../components/Premium/PremiumMark", () => ({ PremiumMark: "PremiumMark" }));
jest.mock("../../components/LiveViewer/PointsIcon", () => ({ PointsIcon: "PointsIcon" }));
jest.mock("../../components/ui/TranslateButton", () => "TranslateButton");
jest.mock("../../components/Chat/measureMessageRow", () => ({ measureMessageRow: jest.fn() }));
jest.mock("../../components/LiveViewer/LiveChatAwayTab", () => ({ LiveChatAwayTab: "LiveChatAwayTab" }));
jest.mock("../../components/DM/UnreadJump", () => ({ UnreadJumpButton: "UnreadJumpButton" }));
jest.mock("../../components/Chat/SwipeToReply", () => ({ __esModule: true, default: ({ children }: any) => children }));
jest.mock("../../components/ChatReactions/ReactionArrival", () => ({
  ReactionArrivalScope: ({ children }: any) => children, ReactionGlyph: "ReactionGlyph", RollingCount: "RollingCount", useReactionHost: () => ({}),
}));

let mockReading = false;
jest.mock("../../libs/haptics", () => ({ haptic: { select: jest.fn() } }));
jest.mock("../../hooks/useHoldChatPlace", () => ({
  useHoldChatPlace: () => ({ maintainVisibleContentPosition: mockReading ? { minIndexForVisible: 0 } : undefined }),
}));

const line = (id: string) => ({ id, status: StreamActivityType.MESSAGE, address: `0x${id}`, createdAt: Number(id), meta: { content: `line ${id}` } }) as any;
const chat = (activities: any[]) => <LiveViewerChat activities={activities} />;

beforeEach(() => { mockDrawn.length = 0; mockFades.length = 0; mockHidden = false; });

it("draws only the new line when one lands", () => {
  const first = [line("1"), line("2"), line("3")];
  const view = render(chat(first));
  expect(mockDrawn).toHaveLength(3);
  mockDrawn.length = 0;
  view.rerender(chat([...first, line("4")]));
  expect(mockDrawn).toEqual(["line 4"]);
});

it("fades a line in once, not again each time it scrolls back into the list", () => {
  const first = [line("1")];
  const next = [...first, line("2")];
  const view = render(chat(first));
  view.rerender(chat(next));
  expect(mockFades.length).toBeGreaterThan(0);
  mockFades.length = 0;
  mockHidden = true;
  view.rerender(chat([...next, line("3")]));
  mockHidden = false;
  view.rerender(chat([...next]));
  expect(mockFades).toHaveLength(0);
});

it("offers the way back to the newest line only while reading back", () => {
  const panel = <LiveViewerChat fillPanel activities={[line("1"), line("2")]} />;
  expect(render(panel).UNSAFE_getByType("UnreadJumpButton" as any).props.show).toBe(false);
  mockReading = true;
  expect(render(panel).UNSAFE_getByType("UnreadJumpButton" as any).props.show).toBe(true);
  mockReading = false;
});
