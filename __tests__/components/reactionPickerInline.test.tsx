import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Keyboard, Modal, Pressable, View } from "react-native";
import { MenuViewport } from "../../components/Chat/MenuViewport";
import { MessageMenuHost, useMessageMenu } from "../../components/Chat/MessageMenuHost";
import ReactionPicker from "../../components/Home/ReactionPicker";

const mockKeyboardShow = new Set<() => void>();
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("@react-navigation/native", () => ({ NavigationContext: require("react").createContext(null) }));
jest.mock("react-native", () => ({
  Platform: { OS: "android" }, View: "View", Modal: "Modal", ScrollView: "ScrollView",
  Text: "Text", Pressable: "Pressable", StyleSheet: { absoluteFill: {}, create: (s: unknown) => s },
  useWindowDimensions: () => ({ width: 390, height: 840 }),
  BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
  Keyboard: {
    dismiss: jest.fn(),
    addListener: (name: string, callback: () => void) => {
      if (name === "keyboardDidShow") mockKeyboardShow.add(callback);
      return { remove: () => mockKeyboardShow.delete(callback) };
    },
  },
}));
jest.mock("react-native-reanimated", () => ({
  __esModule: true, default: { View: "AnimatedView" }, FadeIn: { duration: () => ({}) }, FadeInDown: { duration: () => ({ withInitialValues: () => ({}) }) },
  useSharedValue: (value: number) => ({ value }), useAnimatedStyle: (style: () => object) => style(),
}));
jest.mock("react-native-gesture-handler", () => ({
  GestureDetector: "GestureDetector",
  Gesture: { Pan: () => ({ onUpdate() { return this; }, onEnd() { return this; } }) },
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../i18n/copy", () => ({ translateCopy: (key: string) => key }));
jest.mock("../../context/AuthContext", () => ({ useUser: () => ({ address: "0xme" }) }));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ colors: {}, isLight: true }) }));
jest.mock("../../libs/jsx/surface", () => ({ SolidSurfaceScope: "SolidSurfaceScope" }));
jest.mock("../../components/DM/MessageSurface", () => "MessageSurface");
jest.mock("../../components/ui/SheetGlass", () => ({ useDrawerGlass: () => false }));
jest.mock("../../components/ui/FrostedBackdrop", () => ({ useDrawerBlurSource: () => null }));
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../components/ui/IosGlassPill", () => "IosGlassPill");
jest.mock("../../components/Home/ReactionEmoji", () => ({ ReactionEmoji: "ReactionEmoji" }));
jest.mock("../../libs/reaction-tip", () => ({ markReactionTipSeen: jest.fn() }));
jest.mock("../../libs/format-count", () => ({ formatCount: String }));
jest.mock("../../libs/numbers.util", () => ({ formatCompactNumber: String }));
jest.mock("../../theme/sheetGlass", () => ({}));

it("opens all reactions outside the thumb and leaves the keyboard alone when replying immediately", () => {
  const renders = jest.fn();
  const select = jest.fn();
  let menu!: ReturnType<typeof useMessageMenu<{ id: number }>>;
  function Post() {
    renders();
    menu = useMessageMenu<{ id: number }>();
    return (
      <View testID="thumb">
        <MessageMenuHost menu={menu}>
          {(held, close) => (
            <ReactionPicker open={!!held} onClose={close} current="like" counts={{ dislike: 2 }}
              onSelect={key => { select(held?.id, key); close(); }} />
          )}
        </MessageMenuHost>
      </View>
    );
  }
  const createNodeMock = () => ({ measureInWindow: (cb: (...args: number[]) => void) => cb(0, 20, 390, 460) });
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<MenuViewport><Post /></MenuViewport>, { createNodeMock }); });
  act(() => { menu.open({ id: 17 }); });
  const tiles = () => tree.root.findAllByType(Pressable).filter(p => p.props.accessibilityRole === "menuitem");
  expect(tree.root.findAllByType(Modal)).toHaveLength(0);
  expect(tree.root.findByProps({ testID: "thumb" }).findAllByType(Pressable)).toHaveLength(0);
  expect(tiles()).toHaveLength(9);
  expect(tiles().at(-1)!.props.accessibilityLabel).toBe("reactionInfo.labels.dislike, 2");
  act(() => { tiles().at(-1)!.props.onPress(); });
  expect(select).toHaveBeenCalledWith(17, "dislike");
  expect(tiles()).toHaveLength(0);
  // No time advances between picking and focusing the reply input.
  act(() => { mockKeyboardShow.forEach(show => show()); });
  expect(mockKeyboardShow.size).toBe(0);
  expect(Keyboard.dismiss).not.toHaveBeenCalled();
  expect(renders).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});
