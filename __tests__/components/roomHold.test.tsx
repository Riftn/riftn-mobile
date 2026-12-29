import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Keyboard, Modal, Pressable, ScrollView, View } from "react-native";
import { MenuViewport } from "../../components/Chat/MenuViewport";
import EventChat from "../../components/Events/EventChat";
import TVChatPanel from "../../components/TV/TVChatPanel";

const mockAdd = jest.fn();
const mockRemove = jest.fn();
const mockRoom = jest.fn(() => ({
  messages: [
    { id: "them", content: "first", wallet_address: "0xother", reactions: {} },
    { id: "mine", content: "second", wallet_address: "0xme", reactions: {} },
  ],
  isLoading: false, isHost: false, addReaction: mockAdd, removeReaction: mockRemove,
}));

jest.mock('../../components/ui/SheetEmpty', () => ({ __esModule: true, default: 'SheetEmpty' }));
jest.mock('../../components/ui/EmptyArt', () => ({ __esModule: true, default: 'EmptyArt' }));
jest.mock("../../components/ui/LoadErrorState", () => ({ __esModule: true, default: () => null }));
jest.mock('../../components/Premium/PremiumMark', () => ({ PremiumMark: () => null }));
jest.mock('../../hooks/useComposeTranslate', () => ({ useComposeTranslate: () => ({ busy: false, lang: 'en', pickerOpen: false }) }));
jest.mock('../../components/Settings/LanguageSelectModal', () => 'LanguageSelectModal');
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("@react-navigation/native", () => ({ NavigationContext: require("react").createContext(null) }));
jest.mock("react-native", () => ({
  Platform: { OS: "android" },
  View: "View", Text: "Text", TextInput: "TextInput", Pressable: "Pressable", TouchableOpacity: "TouchableOpacity", ScrollView: "ScrollView",
  Modal: "Modal", StyleSheet: { absoluteFill: {}, create: (s: unknown) => s },
  FlatList: ({ data, renderItem }: any) => data.map((item: any) =>
    require("react").createElement("Row", { key: item.id }, renderItem({ item }))),
  BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
  Keyboard: { dismiss: jest.fn(), metrics: () => ({ screenY: 520, height: 310 }), addListener: () => ({ remove: jest.fn() }) },
}));
jest.mock("react-native-reanimated", () => ({
  __esModule: true, default: { View: "AnimatedView" }, FadeInDown: { duration: () => ({}) }, FadeIn: { duration: () => ({}) },
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../libs/jsx/surface", () => ({ SolidSurfaceScope: "SolidSurfaceScope" }));
jest.mock("../../components/DM/MessageSurface", () => "MessageSurface");
jest.mock("../../components/common/MessageReportHost", () => ({ MessageReportModal: () => null }));
jest.mock("../../theme/sceneText", () => ({ useSceneText: () => undefined }));
jest.mock("../../components/common/PageContentSkeleton", () => "PageContentSkeleton");
jest.mock("../../components/LiveChat/ChatLinesSkeleton", () => ({ ChatLinesSkeleton: "ChatLinesSkeleton" }));
jest.mock("../../components/common/Avatar", () => "Avatar");
jest.mock("../../components/common/SmartImage", () => "SmartImage");
jest.mock("../../components/common/BadgeArtwork", () => "BadgeArtwork");
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../components/ui/TranslateButton", () => "TranslateButton");
jest.mock("../../components/Upload/EmojiSheet", () => "EmojiSheet");
jest.mock("../../components/common/EmojiText", () => ({ expandEmojiTokens: (text: string) => text }));
jest.mock("../../components/ChatReactions/ReactionArrival", () => ({
  ReactionArrivalScope: "ReactionArrivalScope", markReactionHost: jest.fn(), useReactionHost: jest.fn(),
}));
jest.mock("../../context/UserProfileSheetContext", () => ({ useUserProfileSheet: () => ({}) }));
jest.mock("../../context/AuthContext", () => ({
  useUser: () => ({ address: "0xme" }), useAuthState: () => ({ isSignedIn: true }),
  useAuthActions: () => ({ requireAuth: (fn: () => void) => fn() }),
}));
jest.mock("../../hooks/useEventChat", () => ({ useEventChat: () => mockRoom() }));
jest.mock("../../hooks/useTvChat", () => ({ useRoomChat: () => mockRoom() }));
jest.mock("../../hooks/useSurfaceDraft", () => ({ useSurfaceDraft: () => require("react").useState("") }));
jest.mock("../../hooks/useDraftState", () => ({ useDraftState: () => require("react").useState(null) }));
jest.mock("../../hooks/useTranslation", () => ({ useTranslation: () => ({}) }));
jest.mock("../../libs/misc", () => ({ getAvatarUrl: () => "", getBadgeUrl: () => null, resolveBadgeBalance: () => 0 }));
jest.mock("../../libs/bold-markup", () => ({ BoldText: "BoldText", stripBold: (s: string) => s }));
jest.mock("../../libs/date.util", () => ({ formatRelativeFromNow: () => "now", formatClockTime: () => "12:00" }));

it.each(["TV", "Stage", "Event"])("%s holds leave rows in place and actions belong to the selected sender", kind => {
  const panel = kind === "Event" ? <EventChat eventId="e" /> :
    <TVChatPanel channelId="c" room={kind === "Stage" ? { table: "stage_chat_messages", column: "space_id", id: "s" } : undefined} />;
  const createNodeMock = (element: React.ReactElement) => ({
    focus: jest.fn(),
    measureInWindow: (done: (...args: number[]) => void) => {
      const row = !!(element.props as { onLongPress?: unknown }).onLongPress;
      if (row) done(0, 355, 360, 45);
      else done(0, 20, 360, 740);
    },
  });
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<MenuViewport><View testID="content">{panel}</View></MenuViewport>, { createNodeMock }); });
  const content = tree.root.findByProps({ testID: "content" });
  const rows = () => content.findAllByType(Pressable).filter(node => !!node.props.onLongPress);
  const hold = (i: number) => act(() => { rows()[i].props.onLongPress(); });
  const press = (accessibilityLabel: string) => act(() => { tree.root.findByProps({ accessibilityLabel }).props.onPress(); });
  const renders = mockRoom.mock.calls.length;
  const original = rows();
  hold(0);
  expect(content.findAllByProps({ accessibilityLabel: "🔥" })).toHaveLength(0);
  expect(tree.root.findAllByType(Modal)).toHaveLength(0);
  expect(tree.root.findAllByProps({ accessibilityLabel: "dm.reportMessage" })).toHaveLength(1);
  expect(tree.root.findAllByProps({ accessibilityLabel: "common.delete" })).toHaveLength(0);
  const card = tree.root.findByType(ScrollView).parent!;
  expect(Object.assign({}, ...card.props.style)).toMatchObject({ bottom: 248, maxHeight: 484 });
  press("🔥");
  expect(mockAdd).toHaveBeenCalledWith("them", "🔥");
  expect(tree.root.findAllByType(ScrollView)).toHaveLength(0);
  hold(1);
  expect(tree.root.findAllByProps({ accessibilityLabel: "dm.reportMessage" })).toHaveLength(0);
  const ownAction = kind === "Event" ? "events.edit" : "common.delete";
  expect(tree.root.findAllByProps({ accessibilityLabel: ownAction })).toHaveLength(1);
  expect(mockRoom).toHaveBeenCalledTimes(renders);
  expect(rows()[0]).toBe(original[0]);
  expect(rows()[1]).toBe(original[1]);
  press(kind === "Event" ? "events.reply" : "tv.reply");
  expect(tree.root.findAllByType(ScrollView)).toHaveLength(0);
  expect(Keyboard.dismiss).not.toHaveBeenCalled();
  act(() => tree.unmount());
});
