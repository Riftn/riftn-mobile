import { usePerfProbe } from "../../libs/perfTrace";
import React, { useEffect, useRef, useState } from "react";
import {
  Modal,
  TouchableOpacity,
  View,
  Platform,
  StyleSheet,
  type Animated as RNAnimated,
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  TextInput,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_HAIRLINE, minimalPage } from "../../theme/minimal";
import { useYieldToWalletUnlock } from "../../hooks/useYieldToWalletUnlock";
import Animated, { cancelAnimation, Easing, runOnJS, runOnUI, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import DraggableSheet, { SheetScrollView } from "./DraggableSheet";
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import SwipeBackBoundary from '../common/SwipeBackBoundary';
import SheetGlass from "./SheetGlass";
import { OnPaneContext } from "../page/openPage";
import SheetBackdrop, { useSheetBackdrop } from "./SheetBackdrop";
import { SHEET_GLASS_BORDER } from "../../theme/sheetGlass";
import { MOTION, SNAP_SPRING } from "../../theme/motion";
import { exiting, finishExits } from "./sheetExits";
import { useOpenedOnce } from "./WhenOpened";
import { KeepDark, DarkRoom } from "../../libs/jsx/tone";
import ItemMenuHost from "../common/ItemMenuHost";
import SafetyHost from "../Safety/SafetyHost";

export interface GlassModalProps {
  visible: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  /** The window is really on screen (iOS shows nothing over another window from outside it). */
  onShow?: () => void;
  /**
   * The drawer is drawn and on its way up: focus its field here. Android brings
   * the keyboard for an `autoFocus` field the moment it exists, over the page
   * the drawer has not covered yet. Not called on iOS, which waits by itself.
   */
  onRise?: () => void;
  children: React.ReactNode;
  presentation?: "center" | "bottom";
  maxHeight?: number | string;
  /**
   * Whether a centered card blurs the page behind it ("full") or only dims
   * it ("panel", the default). Drawers (`presentation="bottom"`) always blur.
   */
  backdropScope?: "full" | "panel";
  panelHeight?: number | string | RNAnimated.Value;
  wrapPanel?: boolean;
  // When false, disable closing via backdrop press and Android back button
  dismissible?: boolean;
  /**
   * One step back inside the sheet, while it is past its first step. The phone's
   * Back does the same as the arrow drawn there instead of closing everything.
   */
  onBack?: () => void;
  /** For static sheet content. Lists keep their own scroll container. */
  scrollable?: boolean;
  /**
   * Hide while the wallet unlock prompt is up so it is not opened behind this
   * sheet (see useYieldToWalletUnlock). Off only for the unlock sheet itself.
   */
  yieldToWalletUnlock?: boolean;
  /** Floating panels use the same active-theme material as web. `glass` is the
   *  frosted hold menu, see-through in every theme but Minimal. */
  surface?: 'theme' | 'solid' | 'glass';
  /** Stays put above a `scrollable` drawer's list. Dragging it down always
   *  pulls the drawer, wherever the list is scrolled to. */
  header?: React.ReactNode;
  /** Continue the same pull after scrolling back to the top. Also enables
   * full-panel drag on static content without an internal scroll view. */
  dragFromContent?: boolean;
  /** A drawer of rows that must never show the page through it: keeps the
   *  backdrop blur above the sheet but paints the panel near solid. */
  opaque?: boolean;
}

function CardPanel({ offset, enabled, dragArea, onPullClose, headerHeight, leaveTo, ...props }: React.ComponentProps<typeof DraggableSheet>) {
  return <Animated.View {...props} />;
}

/**
 * A reusable modal with a blurred backdrop.
 * - Drawers blur the page behind them through SheetBackdrop (see there for
 *   the per-platform rules and the tinted scrim it falls back to). The Modal's
 *   own fade carries the blur in and out with the sheet.
 *
 * `presentation="bottom"` is a drawer, not a floating card: it spans the full
 * width and is welded to the bottom edge of the screen, with only its top
 * corners rounded and only a top hairline. The device's bottom inset is
 * padding *inside* the panel rather than a gap beneath it — as a gap it left a
 * strip of the dimmed feed showing under every sheet in the app, and the panel
 * read as hovering rather than as a drawer.
 */
const GlassModal: React.FC<GlassModalProps> = (props) => {
  const opened = useOpenedOnce(props.visible);
  return opened ? <MountedGlassModal {...props} /> : null;
};

/** How far Android's keyboard lifted a drawer last time; a usual one until then. */
let lastLift = 360;

const MountedGlassModal: React.FC<GlassModalProps> = ({
  visible,
  onClose,
  onDismiss,
  onShow,
  onRise,
  children,
  presentation = "center",
  maxHeight = "88%",
  backdropScope = "panel",
  panelHeight,
  wrapPanel = true,
  dismissible = true,
  onBack,
  scrollable = false,
  yieldToWalletUnlock = true,
  surface = 'theme',
  opaque = false,
  dragFromContent = false,
  header,
}) => {
  usePerfProbe("GlassModal");
  const insets = useSafeAreaInsets();
  const content = <OnPaneContext.Provider value>{children}</OnPaneContext.Provider>;
  const yielded = useYieldToWalletUnlock(visible, yieldToWalletUnlock);
  const { isMinimal, isLight, skin, theme } = useAppTheme();
  // A sheet is its own themed surface. Opened from a `dark-surface` header
  // (a profile with a community banner) it inherited KeepDark, so its white
  // text stayed white on the light sheet. Outside dark rooms it starts fresh.
  const inDarkRoom = React.useContext(DarkRoom);
  const keepDark = React.useContext(KeepDark);
  const isBottom = presentation === "bottom";
  // Android drawers with their own panel slide in and out; everything else
  // (and iOS, whose stacked modals dismiss together if one lingers) keeps the
  // Modal's window fade.
  const slides = isBottom && wrapPanel && Platform.OS === "android";
  // Drawers in the default dark theme take web's liquid glass; the canvas
  // themes, Minimal and System Light keep their own sheet material.
  const glassDrawer = isBottom && !skin && !isMinimal && !isLight && theme !== "immersive";
  const blurBackdrop = isBottom || backdropScope === "full";
  // The Modal only renders this while it is up, so nothing samples the page
  // once it has faded out.
  const backdrop = useSheetBackdrop(blurBackdrop);
  const holdGlass = surface === 'glass' && !isMinimal;
  const HoldMenuGlass = holdGlass ? require("../common/HoldMenuGlass").default : null;
  const [headerHeight, setHeaderHeight] = useState(0);
  const MessageSurface = surface !== 'solid' ? require("../DM/MessageSurface").default : null;
  const { height: windowHeight } = useWindowDimensions();
  // Drawers start below the screen and slide up once the panel has measured
  // itself; they slide back down before the window goes away.
  const translateY = useSharedValue(slides ? windowHeight : 0);
  const backdropOpacity = useSharedValue(slides ? 0 : 1);
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropOpacity.value }));
  const panelH = useRef(0);
  // The same for the drawing thread, where a pull sends the drawer off by itself.
  const leaveTo = useSharedValue(0);
  const pulledOut = useRef(false);
  const enterPending = useRef(slides);
  const phase = useRef<"idle" | "in" | "out">("idle");
  const scrollRef = useRef<ScrollView>(null);
  const revealInput = () => {
    const input = (TextInput as any).State?.currentlyFocusedInput?.();
    if (input) scrollRef.current?.scrollResponderScrollNativeHandleToKeyboard(input, 24, true);
  };
  const riseRef = useRef(onRise);
  riseRef.current = onRise;
  const riseFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(riseFrame.current), []);
  const rise = () => {
    if (Platform.OS !== "android") return;
    cancelAnimationFrame(riseFrame.current);
    riseFrame.current = requestAnimationFrame(() => {
      riseFrame.current = requestAnimationFrame(() => { if (shownRef.current) riseRef.current?.(); });
    });
  };
  const slideIn = () => {
    enterPending.current = false;
    phase.current = "in";
    rise();
    translateY.value = withTiming(0, { duration: MOTION.open, easing: Easing.out(Easing.cubic) });
    backdropOpacity.value = withTiming(1, { duration: MOTION.backdropIn });
  };
  const restoreTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (restoreTimer.current) clearTimeout(restoreTimer.current);
  }, []);
  const dragClose = () => {
    if (!shownRef.current || !dismissible) return;
    pulledOut.current = true;
    onClose();
    // A parent can keep the drawer open to confirm a discarded draft.
    if (restoreTimer.current) clearTimeout(restoreTimer.current);
    restoreTimer.current = setTimeout(() => {
      if (!shownRef.current) return;
      pulledOut.current = false;
      translateY.value = withSpring(0, SNAP_SPRING);
    }, 48);
  };

  // While the keyboard is up the panel is lifted clear of it, and the bottom
  // inset it would otherwise reserve is under the keyboard — keeping it just
  // parks a dead strip between the sheet and the keys.
  const [keyboardUp, setKeyboardUp] = useState(false);
  // Android lift, from the keyboard event alone. KeyboardAvoidingView's
  // "height" mode re-measures itself against the event on every layout, and
  // Android hands it the keyboardDidHide event as a *change* whose screenY is
  // the main window's visible height — short of this edge-to-edge window by
  // the status and navigation bars. So after the keyboard closed, every sheet
  // stayed parked that far above the bottom, and on some phones the sheet
  // bounced between the two heights for as long as it was open (a recovery
  // sheet recorded on a Xiaomi did this ten times a second).
  // `endCoordinates.height` is the keyboard above the navigation bar, and the
  // panel here reaches the physical bottom, so the lift is that plus the bar.
  // A drawer travels to its new place. Its real space is what moves: a tall
  // drawer also gets shorter, so its top and its bottom go different ways.
  const androidLift = useSharedValue(0);
  const bottomInset = insets.bottom;
  const liftStyle = useAnimatedStyle(() => ({ paddingBottom: isBottom ? androidLift.value : Math.max(0, androidLift.value - bottomInset) }));
  // The bottom inset shrinks as the keys take its place, so nothing steps.
  const panelInsetStyle = useAnimatedStyle(() => ({ paddingBottom: isBottom ? Math.max(0, bottomInset - androidLift.value) : 0 }));
  const underPanelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value - androidLift.value }] }));
  // How far the drawer carries on under itself, in dp. It is drawn before the
  // drawer first rises off the bottom edge: a busy phone drew it half a second
  // late, and the page showed under the lifted drawer until the keys came up.
  const [skirt, setSkirt] = useState(0);
  const liftWaiting = useRef<number | null>(null);
  const liftFrame = useRef(0);
  const skirtRef = useRef(skirt);
  skirtRef.current = skirt;
  // A field takes focus well before its keyboard is up. Drawn from there, the
  // drawer leaves with the keyboard instead of a render behind it.
  const onFieldFocus = slides ? () => { if (!skirtRef.current) setSkirt(lastLift); } : undefined;
  useEffect(() => {
    if (!isBottom && !scrollable && Platform.OS === "ios") return;
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const lift = (to: number) => {
      androidLift.value = slides ? withTiming(to, { duration: MOTION.close, easing: Easing.out(Easing.cubic) }) : to;
    };
    const show = Keyboard.addListener(showEvent, (event) => {
      setKeyboardUp(true);
      if (Platform.OS === "android") {
        const to = Math.max(0, (event?.endCoordinates?.height ?? 0) + bottomInset);
        if (slides && to > bottomInset) lastLift = to;
        if (slides && to > skirtRef.current) {
          liftWaiting.current = to;
          setSkirt(to);
        } else lift(to);
      }
      requestAnimationFrame(revealInput);
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      setKeyboardUp(false);
      liftWaiting.current = null;
      if (Platform.OS === "android") lift(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [isBottom, scrollable, bottomInset, slides, androidLift]);
  useEffect(() => {
    if (!skirt) return;
    liftFrame.current = requestAnimationFrame(() => {
      const to = liftWaiting.current;
      liftWaiting.current = null;
      if (to != null) androidLift.value = withTiming(to, { duration: MOTION.close, easing: Easing.out(Easing.cubic) });
    });
    return () => cancelAnimationFrame(liftFrame.current);
  }, [skirt, androidLift]);

  // Android: a field on the screen underneath can still hold the keyboard when
  // this sheet opens over it (the email-code field behind the account
  // recovery sheet did). This window takes input focus from it, so it cannot
  // be typed into any more, but the two windows then trade the keyboard back
  // and forth. Captured while rendering — before this sheet's own fields mount
  // and autofocus — and let go once the sheet is up, so a field inside the
  // sheet is never the one blurred.
  const shown = visible && !yielded;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  // A drawer stays mounted through its slide out; the Modal goes after it.
  const [mounted, setMounted] = useState(shown);
  if (shown && !mounted) setMounted(true);
  useEffect(() => {
    if (!slides) {
      if (!shown) {
        // Left where the pull put it: it used to jump back up while it faded.
        setMounted(false);
        return;
      }
      rise();
      pulledOut.current = false;
      translateY.value = 0;
      return;
    }
    if (shown) {
      // A drawer opened from another one: the old one steps out at once
      // instead of sliding away underneath.
      finishExits();
      // Already measured (re-opened mid slide-out): go straight back up.
      // Otherwise the panel's first layout starts the slide.
      if (phase.current === "in") return;
      if (panelH.current > 0) slideIn();
      else enterPending.current = true;
      return;
    }
    if (!mounted) return;
    enterPending.current = false;
    phase.current = "out";
    const pulled = pulledOut.current;
    pulledOut.current = false;
    const out = panelH.current || windowHeight;
    const finish = () => {
      exiting.delete(finish);
      if (shownRef.current) return;
      panelH.current = 0;
      phase.current = "idle";
      enterPending.current = true;
      cancelAnimation(backdropOpacity);
      backdropOpacity.value = 0;
      translateY.value = windowHeight;
      setMounted(false);
    };
    exiting.add(finish);
    backdropOpacity.value = withTiming(0, { duration: MOTION.backdropOut });
    if (pulled) {
      // Already on its way down: only what is left of the slide, or a drawer
      // that is gone would hold the page back for another whole one.
      runOnUI(() => {
        "worklet";
        const left = Math.max(0, Math.min(1, 1 - translateY.value / out));
        translateY.value = withTiming(out, { duration: MOTION.close * left, easing: Easing.out(Easing.quad) }, (done) => {
          if (done) runOnJS(finish)();
        });
      })();
    } else {
      translateY.value = withTiming(out, {
        duration: MOTION.close, easing: Easing.out(Easing.quad),
      }, (done) => {
        if (done) runOnJS(finish)();
      });
    }
    return () => { exiting.delete(finish); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, slides]);
  const BackdropFade: React.ComponentType<any> = slides ? Animated.View : View;
  const KeyboardSpace: React.ComponentType<any> = Platform.OS === "android" ? Animated.View : KeyboardAvoidingView;
  const onPanelLayout = (e: { nativeEvent: { layout: { height: number } } }) => {
    const h = e.nativeEvent.layout.height;
    leaveTo.value = h;
    if (!slides) return;
    panelH.current = h;
    if (enterPending.current && shownRef.current) {
      translateY.value = h;
      slideIn();
    }
  };
  const wasShown = useRef(false);
  const inputBehind = useRef<unknown>(null);
  const inputState = (TextInput as any).State;
  if (shown && !wasShown.current && Platform.OS === "android") {
    inputBehind.current = inputState?.currentlyFocusedInput?.() ?? null;
  }
  wasShown.current = shown;
  useEffect(() => {
    if (!shown || Platform.OS !== "android") return;
    const behind = inputBehind.current;
    inputBehind.current = null;
    if (behind && inputState?.currentlyFocusedInput?.() === behind) {
      inputState.blurTextInput(behind);
    }
  }, [shown, inputState]);

  const material = HoldMenuGlass ? <HoldMenuGlass backdropBlurred={backdrop.blurred} /> : glassDrawer ? <SheetGlass blur={!opaque} backdropBlurred={!opaque && backdrop.blurred} /> : MessageSurface ? <MessageSurface /> : null;
  const Panel = isBottom ? DraggableSheet : CardPanel;
  const ContentScroll = isBottom ? SheetScrollView : ScrollView;
  const dragArea = scrollable ? (dragFromContent ? "handoff" : "panel") : (dragFromContent ? "panel" : "header");

  return (
    <Modal
      visible={slides ? mounted : shown}
      transparent
      // Drawers draw their own slide and backdrop fade (see above); cards
      // keep the window fade.
      animationType={slides ? "none" : "fade"}
      // Prevent Android back button from closing when not dismissible
      onRequestClose={dismissible ? onBack ?? onClose : () => {}}
      // Stepping aside for the unlock prompt is not the sheet closing.
      onDismiss={yielded ? undefined : onDismiss}
      onShow={onShow}
      hardwareAccelerated
      // Every other sheet in the app sets this; GlassModal was the one that
      // did not, so on Android its window stopped short of the system bars and
      // the dim never reached them. A bottom sheet then sat above the gesture
      // bar AND paid the inset again as padding, which is the double gap that
      // left a strip of the feed showing under it.
      statusBarTranslucent
      navigationBarTranslucent
    >
      {/* The insets are spent on the foreground, never on this container, so
          the dim (and the blur) reach the status bar and the gesture bar
          instead of stopping short of both. */}
      <KeepDark.Provider value={inDarkRoom && keepDark}>
      <GestureHandlerRootView style={styles.container}>
      <SwipeBackBoundary onBack={dismissible ? onBack ?? onClose : undefined} enabled={visible && !yielded && dismissible}>
      <View style={styles.container}>
        {/* Drawers (and "full" cards) blur the page behind them, a centred
            card only dims it. A tap anywhere on it dismisses. */}
        <BackdropFade style={slides ? [StyleSheet.absoluteFill, backdropStyle] : StyleSheet.absoluteFill}>
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => { if (dismissible && shownRef.current) onClose(); }}
            style={StyleSheet.absoluteFill}
          >
            <SheetBackdrop backdrop={backdrop} />
          </TouchableOpacity>
        </BackdropFade>

        {/* The insets live on this layer, not on the KeyboardAvoidingView:
            `behavior="padding"` composes its own paddingBottom over whatever
            style it is handed, so a bottom inset set there is silently dropped.
            A drawer wants none of it anyway — it owns the bottom edge. */}
        <View
          onFocus={onFieldFocus}
          style={[
            styles.foreground,
            {
              paddingTop: insets.top,
              paddingBottom: isBottom ? 0 : insets.bottom,
            },
          ]}
          pointerEvents="box-none"
        >
          {/* Keyboard handling lives here so every GlassModal sheet gets it:
              Android is edge-to-edge (SDK 54), where the window no longer
              resizes for the keyboard, so inputs in bottom sheets were
              covered. iOS keeps KeyboardAvoidingView ("padding"); Android
              pads by the measured lift above instead (see androidLift). No
              keyboardVerticalOffset: the modal window starts at the top of
              the screen and this view's layout y already includes the
              foreground's top padding, so an offset counts the status bar
              twice and parks the sheet that far above the keys. */}
          {/* The drawer carries on under itself: the keyboard used to slide
              away from a hole with the page showing through. Its own surface is
              drawn twice as tall, so no edge or sheen marks the join. */}
          {slides && skirt > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[styles.panel, styles.underPanel, { height: skirt, bottom: -skirt }, isMinimal && { backgroundColor: minimalPage(isLight) }, (glassDrawer || holdGlass) && styles.glassPanelDrawer, underPanelStyle]}
            >
              <View style={[styles.underPanel, { top: -skirt, bottom: -2 }]}>
                {material}
              </View>
            </Animated.View>
          ) : null}
          <KeyboardSpace
            {...(Platform.OS === "ios" ? { behavior: "padding", enabled: true } : null)}
            style={[
              styles.foregroundWrapper,
              {
                justifyContent: isBottom ? "flex-end" : "center",
                paddingHorizontal: isBottom ? 0 : 16,
              },
              // A centered card's foreground already pads the navigation bar.
              Platform.OS === "android" ? liftStyle : null,
            ]}
          >
            {wrapPanel ? (
              <Panel
                offset={translateY}
                leaveTo={leaveTo}
                enabled={shown && dismissible}
                dragArea={dragArea}
                headerHeight={headerHeight}
                onPullClose={dragClose}
                onLayout={onPanelLayout}
                style={[
                  styles.panel,
                  isBottom ? styles.panelDrawer : styles.panelCard,
                  isMinimal && (isBottom ? styles.minimalPanelDrawer : styles.minimalPanelCard),
                  isMinimal && { backgroundColor: minimalPage(isLight) },
                  glassDrawer && styles.glassPanelDrawer,
                  theme === 'scroller' && (isBottom
                    ? { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopColor: '#39393D' }
                    : { borderRadius: 18, borderColor: '#343438' }),
                  holdGlass && { backgroundColor: "transparent", borderTopColor: skin?.card.borderTopColor ?? "rgba(255,255,255,0.22)" },
                  {
                    maxHeight: maxHeight as any,
                    height: panelHeight as any,
                    paddingBottom: isBottom && !keyboardUp ? insets.bottom : 0,
                  },
                  Platform.OS === "android" ? panelInsetStyle : null,
                ]}
              >
                {isBottom ? <View pointerEvents="none" style={styles.drawerMaterial}>{material}</View> : material}
                {header ? (
                  <View collapsable={false} onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>{header}</View>
                ) : null}
                {scrollable ? (
                  <ContentScroll
                    ref={scrollRef}
                    style={{ flexShrink: 1 }}
                    onLayout={() => { if (keyboardUp) requestAnimationFrame(revealInput); }}
                    onContentSizeChange={() => { if (keyboardUp) requestAnimationFrame(revealInput); }}
                    keyboardShouldPersistTaps="handled"
                    nestedScrollEnabled
                    bounces={false}
                    scrollEventThrottle={16}
                  >
                    {content}
                  </ContentScroll>
                ) : content}
              </Panel>
            ) : (
              content
            )}
          </KeyboardSpace>
        </View>
      </View>
      </SwipeBackBoundary>
      <ItemMenuHost nested active={visible} />
      <SafetyHost nested active={visible} />
      </GestureHandlerRootView>
      </KeepDark.Provider>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  foreground: {
    flex: 1,
  },
  foregroundWrapper: {
    flex: 1,
    alignItems: "center",
  },
  panel: {
    width: "100%",
    overflow: "hidden",
    // Opaque: these panels sit over chat/video, and the old 68% fill let
    // content bleed through behind text.
    backgroundColor: "#0C0C0E",
    borderColor: "rgba(255,255,255,0.14)",
  },
  underPanel: { position: "absolute", left: 0, right: 0 },
  // The material's own rim runs past the bottom edge, where a lifted drawer showed it as a line.
  drawerMaterial: { position: "absolute", top: 0, left: 0, right: 0, bottom: -2 },
  panelCard: {
    borderRadius: 16,
    borderWidth: 1,
  },
  // Welded to the bottom and both sides: the only edge that can show a border
  // is the top one, and the only corners that can be round are the top two.
  panelDrawer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
  },
  glassPanelDrawer: {
    backgroundColor: "transparent",
    borderColor: SHEET_GLASS_BORDER,
  },
  // Minimal: a panel in the page colour, one hairline where it meets the page — all
  // four sides on a floating card, the top edge only on a drawer.
  minimalPanelCard: {
    borderColor: MINIMAL_HAIRLINE,
    borderWidth: 1,
    shadowOpacity: 0,
    elevation: 0,
  },
  minimalPanelDrawer: {
    borderColor: MINIMAL_HAIRLINE,
    borderTopWidth: 1,
    shadowOpacity: 0,
    elevation: 0,
  },
});

export default GlassModal;
