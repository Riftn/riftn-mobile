/**
 * The two pieces the settings search jump needs on screen.
 *
 * `SettingsScrollView` is a drop-in for the `ScrollView` each settings panel
 * already uses — it hands its ref to the reveal store so a jump knows what to
 * scroll. Only one panel is mounted at a time, so one scroller is enough.
 *
 * `SettingsAnchor` wraps a section and does two things: reports its `y` inside
 * that scroll view (a direct child of the ScrollView, so `onLayout` is already
 * in content coordinates), and flashes when a search result points at it. The
 * flash is a white pulse, monochrome like the rest of the app, and it is what
 * turns "we switched your tab" into "this is the one".
 */
import { usePanelScrollEvents } from "../../hooks/useFeedScrollLifecycle";
import React, { createContext, useCallback, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import {
  Animated,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ScrollViewProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '../ui/Icon';

/** Height of the floating tab bar pill plus its gap above the home bar. */
const SETTINGS_TAB_BAR_ROOM = 96;
import { useAppTheme } from '../../context/ThemeContext';

import {
  cancelPendingSettingsReveal,
  registerSettingsAnchor,
  setSettingsScroller,
  subscribeSettingsHighlight,
  unregisterSettingsAnchor,
  getSettingsHighlight,
} from '../../libs/settings-search';

/**
 * The page bento web puts every settings surface in (`[data-page-bento]`,
 * `bg-zinc-900 rounded-2xl`): the theme's own card on the canvas themes,
 * nothing at all on minimal (web dissolves bentos into the page there).
 */
export function useSettingsBentoStyle(): ViewStyle {
  const { colors, isMinimal, skin, theme } = useAppTheme();
  if (skin) return skin.card;
  // Minimal and System (full immersive) have no bento: rows sit on the page.
  if (isMinimal || theme === 'system' || theme === 'immersive') return { backgroundColor: 'transparent', borderRadius: 0 };
  return { backgroundColor: colors.neutrals[800], borderRadius: 16 };
}

/**
 * The open tab's name and icon. Web heads every tab's bento with them
 * (`<Palette /> Appearance`); the settings screen provides it so each panel
 * does not have to draw its own.
 */
export const SettingsPanelContext = createContext<{ title: string; icon: IconName } | null>(
  null,
);

const PanelHeader: React.FC<{ title: string; icon: IconName }> = ({ title, icon }) => {
  const { colors } = useAppTheme();
  return (
    <View className="flex-row items-center mb-2" style={{ gap: 12 }}>
      <Icon name={icon} size={20} color={colors.neutrals[500]} />
      <Text className="text-white text-lg font-semibold">{title}</Text>
    </View>
  );
};

/**
 * True inside a settings page bento. The row primitives are also used outside
 * Settings (ConnectScreen), where there is no bento to sit on, and keep their
 * boxed card there.
 */
export const InSettingsBento = createContext(false);

/**
 * The bento is the scroll content container itself rather than a view inside
 * it, so every SettingsAnchor stays a direct child and its onLayout `y` is
 * still a scroll offset.
 */
const PanelContentRef = createContext<React.RefObject<View | null> | null>(null);
const PANEL_TOP = 8;

export const SettingsScrollView: React.FC<ScrollViewProps> = ({
  children,
  contentContainerStyle,
  onScrollBeginDrag,
  ...rest
}) => {
  const events = usePanelScrollEvents({ ...rest, onScrollBeginDrag });
  const bento = useSettingsBentoStyle();
  const contentRef = useRef<View>(null);
  const { skin } = useAppTheme();
  const panel = useContext(SettingsPanelContext);
  const insets = useSafeAreaInsets();
  // React detaches the outgoing panel's ref (calling this with null) before it
  // attaches the incoming one, so the switch lands in the right order. An
  // unmount effect clearing the scroller would not: passive cleanup runs after
  // the new panel has already registered, and would blank it again.
  const attach = useCallback((node: ScrollView | null) => {
    setSettingsScroller(node);
  }, []);

  return (
    <ScrollView
      ref={attach}
      keyboardShouldPersistTaps="handled"
      {...rest}
      {...events}
      onScrollBeginDrag={(event) => {
        cancelPendingSettingsReveal();
        events.onScrollBeginDrag?.(event);
      }}
      // Room under the card for the floating tab bar and the home bar, so the
      // last row of a panel scrolls fully above them instead of half under.
      contentContainerStyle={{ paddingBottom: insets.bottom + SETTINGS_TAB_BAR_ROOM }}
    >
      <View ref={contentRef} collapsable={false}
        style={[
          contentContainerStyle,
          bento,
          { marginHorizontal: skin ? 8 : 0, marginTop: PANEL_TOP, padding: 16, paddingBottom: 24 },
        ]}
      >
        <InSettingsBento.Provider value>
          {panel ? <PanelHeader title={panel.title} icon={panel.icon} /> : null}
          <PanelContentRef.Provider value={contentRef}>{children}</PanelContentRef.Provider>
        </InSettingsBento.Provider>
      </View>
    </ScrollView>
  );
};

export const SettingsAnchor: React.FC<{ id: string; children: React.ReactNode }> = ({
  id,
  children,
}) => {
  const target = useRef<View>(null);
  const panel = useContext(PanelContentRef);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const fallback = e.nativeEvent.layout.y;
    registerSettingsAnchor(id, fallback, (done) => {
      if (!target.current || !panel?.current) { done(fallback); return; }
      // Nested rows report a parent-relative y. Measure only the selected
      // row against the content container, never every row during a scroll.
      target.current.measureLayout(panel.current, (_x, y) => done(y + PANEL_TOP), () => done(fallback));
    });
  }, [id, panel]);
  useEffect(() => () => unregisterSettingsAnchor(id), [id]);
  const highlight = useSyncExternalStore(subscribeSettingsHighlight, () => {
    const hit = getSettingsHighlight();
    return hit?.anchor === id ? hit.nonce : 0;
  });
  return (
    <View ref={target} collapsable={false} onLayout={onLayout}>
      {highlight ? <SettingsPulse key={highlight} /> : null}
      {children}
    </View>
  );
};

function SettingsPulse() {
  const { isLight } = useAppTheme();
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const pulse = Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 260, useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0.35, duration: 320, useNativeDriver: true }),
      Animated.timing(glow, { toValue: 1, duration: 320, useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0, duration: 700, useNativeDriver: true }),
    ]);
    pulse.start();
    return () => pulse.stop();
  }, [glow]);
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
    borderRadius: 18,
    backgroundColor: isLight ? 'rgba(11,11,13,0.08)' : 'rgba(255,255,255,0.14)',
    opacity: glow,
  }]} />;
}
