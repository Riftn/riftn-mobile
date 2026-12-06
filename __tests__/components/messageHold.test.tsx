import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { BackHandler, Keyboard, Modal, ScrollView, TouchableOpacity } from "react-native";
import { MessageMenuHost, useMessageMenu } from "../../components/Chat/MessageMenuHost";
import MessageContextMenu from "../../components/DM/MessageContextMenu";
import HoldSheet from "../../components/ui/HoldSheet";
import type { DmMessage } from "../../services/dm/dm.types";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("@react-navigation/native", () => ({ NavigationContext: require("react").createContext(null) }));
jest.mock("react-native", () => ({
  Platform: { OS: "android" },
  View: "View", Text: "Text", Pressable: "Pressable", ScrollView: "ScrollView",
  Modal: "Modal", TouchableOpacity: "TouchableOpacity", StyleSheet: { absoluteFill: {} },
  BackHandler: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  Keyboard: { dismiss: jest.fn(), addListener: jest.fn(() => ({ remove: jest.fn() })) },
}));
jest.mock("react-native-reanimated", () => ({
  __esModule: true, default: { View: "AnimatedView" },
  FadeIn: { duration: () => ({}) }, Easing: { out: jest.fn() },
}));
jest.mock("react-native-safe-area-context", () => ({}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../libs/jsx/surface", () => ({ SolidSurfaceScope: "SolidSurfaceScope" }));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ isLight: true }) }));
jest.mock("../../components/DM/MessageSurface", () => "MessageSurface");
jest.mock("../../components/common/MessageReportHost", () => ({}));
jest.mock("../../components/common/Avatar", () => "Avatar");
jest.mock("../../components/common/SmartImage", () => "SmartImage");
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../components/DM/PaymentBadge", () => "PaymentBadge");
jest.mock("../../components/DM/OpenedMarker", () => "OpenedMarker");
jest.mock("../../components/DM/TranslateToHost", () => ({}));
jest.mock("../../components/ChatReactions/ReactionArrival", () => ({}));
jest.mock("../../libs/misc", () => ({}));
jest.mock("../../libs/chatMessageLink", () => ({}));
jest.mock("../../libs/clipboard.utils", () => ({}));
jest.mock("../../libs/date.util", () => ({ formatChatTimeSmart: () => "12:00" }));
jest.mock("../../libs/saveMessageMedia", () => ({}));
jest.mock("../../libs/assistantMedia", () => ({}));
jest.mock("../../libs/copyMessageMedia", () => ({}));
jest.mock("../../libs/dm-translation-store", () => ({ canTranslateDm: () => false }));
jest.mock("../../libs/bold-markup", () => ({}));
jest.mock("../../libs/callNote", () => ({}));

const layout = { x: 0, y: 320, width: 390, height: 48 };
const createNodeMock = () => ({ measureInWindow: (done: (...args: number[]) => void) => done(0, 32, 390, 415) });

it("repeated holds, Back, quick reaction and Reply leave the thread mounted and target the current DM", () => {
  const renders = jest.fn();
  const reply = jest.fn();
  const react = jest.fn();
  let menu!: ReturnType<typeof useMessageMenu<DmMessage>>;
  function Thread() {
    renders();
    menu = useMessageMenu<DmMessage>();
    return (
      <MessageMenuHost menu={menu}>
        {(held, close) => held && (
          <MessageContextMenu visible message={held} layout={layout} keyboardInset={295} isMine={false}
            onClose={close} onReply={() => reply(held._id)} onReact={emoji => react(held._id, emoji)} />
        )}
      </MessageMenuHost>
    );
  }
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<Thread />, { createNodeMock }); });
  const hold = (id: string, pending = false) => act(() => {
    menu.open({ _id: id, msgType: "msg", content: "one original", _optimistic: pending } as unknown as DmMessage);
  });
  const replyButtons = () => tree.root.findAllByType(TouchableOpacity)
    .filter(button => button.findAllByProps({ children: "dm.reply" }).length);
  hold("one");
  expect(tree.root.findAllByType(Modal)).toHaveLength(0);
  expect(tree.root.findAllByProps({ children: "one original" })).toHaveLength(0);
  expect(tree.root.findAllByType(ScrollView)[0].props.keyboardShouldPersistTaps).toBe("always");
  act(() => { jest.mocked(BackHandler.addEventListener).mock.calls.at(-1)?.[1](); });
  expect(tree.root.findAllByType(MessageContextMenu)).toHaveLength(0);
  hold("two");
  act(() => { tree.root.findByProps({ accessibilityLabel: "🔥" }).props.onPress(); });
  expect(react).toHaveBeenCalledWith("two", "🔥");
  hold("three");
  act(() => { replyButtons()[0].props.onPress(); });
  expect(reply).toHaveBeenCalledWith("three");
  expect(tree.root.findAllByType(MessageContextMenu)).toHaveLength(0);
  hold("temporary", true);
  expect(replyButtons()).toHaveLength(0);
  expect(tree.root.findAllByProps({ accessibilityLabel: "🔥" })).toHaveLength(0);
  expect(renders).toHaveBeenCalledTimes(1);
  expect(Keyboard.dismiss).not.toHaveBeenCalled();
  act(() => tree.unmount());
});

it("public chat holds do not move the list or dismiss an open keyboard", () => {
  const lift = jest.fn();
  const reply = jest.fn();
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<HoldSheet inline visible frame layout={layout} keyboardInset={295} onLift={lift}
      onClose={jest.fn()} reactions={null} tiles={[{ key: "reply", label: "Reply", icon: "Reply", onPress: reply }]} />,
    { createNodeMock });
  });
  expect(tree.root.findAllByType(Modal)).toHaveLength(0);
  act(() => { tree.root.findByProps({ accessibilityLabel: "Reply" }).props.onPress(); });
  expect(reply).toHaveBeenCalledTimes(1);
  expect(lift).not.toHaveBeenCalled();
  expect(Keyboard.dismiss).not.toHaveBeenCalled();
  act(() => tree.unmount());
});
