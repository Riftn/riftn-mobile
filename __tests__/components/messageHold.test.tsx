import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { BackHandler, Keyboard, Modal, Pressable, ScrollView, TouchableOpacity, View } from "react-native";
import { MessageMenuHost, useMenuAutoFollow, useMessageMenu } from "../../components/Chat/MessageMenuHost";
import { MenuViewport, useMenuBack } from "../../components/Chat/MenuViewport";
import CommentMenuHost, { useCommentMenu } from "../../components/Comments/CommentMenuHost";
import type { Comment } from "../../services/nft.service";
import HeldPostMenu, { useHeldPostMenu } from "../../components/Home/HeldPostMenu";
import FeedCard from "../../components/Home/FeedCard";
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
  FadeInDown: { duration: () => ({}) }, FadeIn: { duration: () => ({}) }, Easing: { out: jest.fn() },
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 24 }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/Home/FeedCard", () => "FeedCard");
jest.mock("../../context/AuthContext", () => ({ useAuthState: () => ({ isSignedIn: true }) }));
jest.mock("../../components/Notifications/ReplyThreadSettings", () => "ReplyThreadSettings");
jest.mock("../../libs/shareRef", () => ({}));
jest.mock("../../config", () => ({}));
jest.mock("../../libs/reactions", () => ({ reactionMeta: (key: string) => ({ emoji: key }) }));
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
jest.mock("../../hooks/useSaveGifAction", () => ({ useSaveGifAction: () => () => null }));
jest.mock("../../libs/dm-translation-store", () => ({ canTranslateDm: () => false }));
jest.mock("../../libs/bold-markup", () => ({ stripBold: (value: string) => value }));
jest.mock("../../libs/callNote", () => ({ localizeDmCallPreview: () => null }));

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
  expect(tree.root.findAllByProps({ testID: "action-backdrop" })).toHaveLength(0);
  expect(tree.root.findAllByType(Modal)).toHaveLength(0);
  expect(tree.root.findByProps({ children: "one original" }).props.numberOfLines).toBe(1);
  expect(tree.root.findAllByType(ScrollView)[0].props.keyboardShouldPersistTaps).toBe("always");
  act(() => { jest.mocked(BackHandler.addEventListener).mock.calls.at(-1)?.[1](); });
  expect(tree.root.findAllByType(MessageContextMenu)).toHaveLength(0);
  act(() => {
    menu.open({ _id: "locked", msgType: "media", lock: true, content: "private caption",
      mediaUrls: [{ type: "image", url: "https://example.com/locked.jpg" }] } as unknown as DmMessage);
  });
  expect(tree.root.findAllByProps({ children: "private caption" })).toHaveLength(0);
  expect(tree.root.findAllByProps({ children: "dm.mediaEmoji" })).toHaveLength(1);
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
    tree = create(<HoldSheet preview={{ sender: "Sam", text: "Hello" }} inline visible frame layout={layout} keyboardInset={295} onLift={lift}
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


it.each([
  [true, 0, 84],
  [true, "auto", 84],
  [true, 295, 8],
  [false, 0, 32],
  [false, "auto", 32],
  [false, 295, 8],
] as const)("places comment actions with tab bar %s and keyboard inset %s", (aboveTabBar, keyboardInset, bottom) => {
  let controller!: ReturnType<typeof useCommentMenu>;
  function Thread() {
    controller = useCommentMenu();
    return <CommentMenuHost controller={controller} tokenId={1} keyboardInset={keyboardInset} aboveTabBar={aboveTabBar}
      onReply={jest.fn()} onEdit={jest.fn()} onDelete={jest.fn()}
      onLike={jest.fn()} onDislike={jest.fn()} onShowLikers={jest.fn()} />;
  }
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<Thread />, { createNodeMock }); });
  act(() => controller.open({ id: 1, content: "hello" } as Comment, layout,
    { liked: false, disliked: false, isOwnComment: false, isReply: false }));
  const drawer = tree.root.findByType(ScrollView).parent!;
  expect(tree.root.findAllByProps({ testID: "action-backdrop" }).length).toBeGreaterThan(0);
  expect(drawer.props.style).toContainEqual({ bottom, maxHeight: 415 - bottom - 8 });
  expect(tree.root.findAllByProps({ accessibilityLabel: "communities.pinnedMore" })).toHaveLength(0);
  expect(tree.root.findByProps({ accessibilityLabel: "common.copy" })).toBeDefined();
  expect(tree.root.findByProps({ accessibilityLabel: "postOptions.share" })).toBeDefined();
  act(() => tree.unmount());
});

it("opens a comment above the scrolling card, with Back, reply and reactions scoped to that comment", () => {
  const renders = jest.fn();
  const measure = jest.fn();
  const lift = jest.fn();
  const reply = jest.fn();
  const react = jest.fn();
  const leave = jest.fn();
  let controller!: ReturnType<typeof useCommentMenu>;
  let back!: () => void;
  function Thread() {
    renders();
    controller = useCommentMenu(measure);
    return (
      <View testID="thread">
        <CommentMenuHost controller={controller} tokenId={1} keyboardInset="auto" onLift={lift}
          onReply={reply} onEdit={jest.fn()} onDelete={jest.fn()} onReport={jest.fn()} onPin={jest.fn()}
          onLike={jest.fn()} onDislike={jest.fn()} onShowLikers={jest.fn()} />
      </View>
    );
  }
  function Panel() {
    const menu = useMenuBack(leave);
    back = menu.onRequestClose;
    return <MenuViewport backRef={menu.backRef}><Thread /></MenuViewport>;
  }
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<Panel />, { createNodeMock }); });
  const hold = (id: number, own = false) => act(() => {
    controller.open({ id, content: "hello" } as Comment, layout,
      { liked: false, disliked: false, isOwnComment: own, isReply: true, react });
  });
  hold(1);
  expect(tree.root.findByProps({ testID: "thread" }).findAllByType(ScrollView)).toHaveLength(0);
  expect(tree.root.findAllByType(ScrollView)).toHaveLength(1);
  expect(tree.root.findAllByProps({ accessibilityLabel: "communities.pin" })).toHaveLength(0);
  expect(tree.root.findAllByProps({ accessibilityLabel: "communities.pinnedMore" })).toHaveLength(0);
  expect(tree.root.findByProps({ accessibilityLabel: "postOptions.report" })).toBeDefined();
  expect(tree.root.findAllByProps({ accessibilityLabel: "common.delete" })).toHaveLength(0);
  act(() => { back(); });
  expect(leave).not.toHaveBeenCalled();
  expect(tree.root.findAllByType(ScrollView)).toHaveLength(0);
  hold(2);
  act(() => { tree.root.findByProps({ accessibilityLabel: "communities.reply" }).props.onPress(); });
  expect(reply).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }));
  hold(3);
  const love = tree.root.findAllByType(TouchableOpacity).find(node => node.findAllByProps({ children: "love" }).length);
  act(() => { love!.props.onPress(); });
  expect(react).toHaveBeenCalledWith("love");
  hold(4, true);
  expect(tree.root.findAllByProps({ children: "love" })).toHaveLength(0);
  expect(tree.root.findAllByProps({ accessibilityLabel: "postOptions.report" })).toHaveLength(0);
  expect(tree.root.findAllByProps({ accessibilityLabel: "communities.pinnedMore" })).toHaveLength(0);
  expect(tree.root.findByProps({ accessibilityLabel: "common.delete" })).toBeDefined();
  expect(tree.root.findAllByProps({ accessibilityLabel: "common.edit" })).toHaveLength(1);
  act(() => { tree.root.findAllByType(Pressable).find(p => p.props.accessibilityLabel === "common.close")!.props.onPress(); });
  act(() => { back(); });
  expect(leave).toHaveBeenCalledTimes(1);
  expect(measure).not.toHaveBeenCalled();
  expect(lift).not.toHaveBeenCalled();
  expect(Keyboard.dismiss).not.toHaveBeenCalled();
  expect(renders).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});

it("opens grid menus without rendering the feed again, and releases the correct post", () => {
  const renders = jest.fn();
  let post!: ReturnType<typeof useHeldPostMenu>;
  function Grid() {
    renders();
    post = useHeldPostMenu();
    return <HeldPostMenu menu={post.menu} />;
  }
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<Grid />); });
  for (const id of ["one", "two"]) {
    act(() => { post.hold({ id } as Parameters<typeof post.hold>[0]); });
    const props = tree.root.findByType(FeedCard).props;
    expect(props.item.id).toBe(id);
    expect(props.isAutoplayActive).toBe(false);
    act(() => { props.menuHost.onDone(); });
    expect(tree.root.findAllByType(FeedCard)).toHaveLength(0);
  }
  expect(renders).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});

it("waits for dismissal before following arrivals and never pulls a reader out of history", () => {
  const scrollToEnd = jest.fn();
  const list = { current: { scrollToEnd } };
  const atBottom = { current: true };
  let follow!: () => void;
  let menu!: ReturnType<typeof useMessageMenu<{ id: number }>>;
  function Room() {
    menu = useMessageMenu<{ id: number }>();
    const tracking = useMenuAutoFollow(list, atBottom);
    follow = tracking.follow;
    return <MessageMenuHost menu={menu} onVisibilityChange={tracking.onVisibilityChange}>{() => null}</MessageMenuHost>;
  }
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<Room />); });
  act(() => { menu.open({ id: 1 }); });
  follow();
  follow();
  expect(scrollToEnd).not.toHaveBeenCalled();
  act(() => { menu.close(); });
  expect(scrollToEnd).toHaveBeenCalledTimes(1);
  expect(scrollToEnd).toHaveBeenCalledWith({ animated: false });
  act(() => { menu.open({ id: 2 }); });
  follow();
  atBottom.current = false;
  act(() => { menu.close(); });
  follow();
  expect(scrollToEnd).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});
