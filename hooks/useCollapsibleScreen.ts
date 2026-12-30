import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import { useCallback, useEffect, useState } from 'react';
import { useUprightWindow } from "./useUprightWindow";
import { type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../context/ThemeContext';
import { useCollapsibleHeader } from './useCollapsibleHeader';
import { usePanelScrollEvents } from './useFeedScrollLifecycle';
import { recallLayout, recalledSize, rememberLayout } from '../libs/launchLayoutMemo';

// Its rows drawn before the header's height is known sit under the header's
// own buttons, then jump. They wait for the height instead.
const WAITING = { opacity: 0 } as const;

/**
 * Everything a screen needs to get the hide-on-scroll header, in one hook.
 *
 * `useCollapsibleHeader` gives the animation; wiring it to a screen took six
 * separate pieces done by hand — an absolutely positioned animated header, the
 * measured height fed back as content padding, `onScroll` plus
 * `scrollEventThrottle`, `scrollIndicatorInsets`, and `progressViewOffset` on
 * the RefreshControl. Miss one and the symptom is content sitting under the
 * header or a refresh spinner behind it. Three screens of sixty-seven had it,
 * which is the reason: web gets the same behaviour from one CSS rule and an
 * attribute, so the two apps had drifted badly apart.
 *
 * Usage — note that the header is rendered last, over the scroller:
 *
 *   const { headerProps, underProps, listProps, refreshOffset } = useCollapsibleScreen('stores');
 *   ...
 *   <UnderHeader {...underProps}>
 *     <Animated.FlatList {...listProps({ padding: 16 })}
 *       refreshControl={<RefreshControl progressViewOffset={refreshOffset} … />} />
 *   </UnderHeader>
 *   <CollapsibleHeader {...headerProps}><ScreenHeader title={…} /></CollapsibleHeader>
 *
 * The list must be an `Animated.*` component — `scrollHandler` is a Reanimated
 * worklet, so it runs on the UI thread and never touches the JS thread while
 * you scroll.
 */
export function useCollapsibleScreen(name: string, options?: { bottomPadding?: number }) {
  const { theme } = useAppTheme();
  const { width } = useUprightWindow();
  const insets = useSafeAreaInsets();
  // The height from the last visit, so the page opens with its rows in place.
  const memo = `${name}:${theme}:${Math.round(width)}`;
  const [initialHeight] = useState(() => recalledSize(recallLayout(memo), 'headerHeight', 0));
  const {
    headerHeight,
    headerAnimatedStyle,
    onHeaderLayout,
    headerRef,
    scrollHandler,
    showHeader,
    translateY,
  } = useCollapsibleHeader({ initialHeight, clearOf: insets.top });
  useEffect(() => { if (headerHeight > 0) rememberLayout(memo, { headerHeight }); }, [memo, headerHeight]);
  // Hold cache writes through momentum on Leaderboard and Communities.
  // The continuous header animation stays on the UI thread.
  const panelEvents = usePanelScrollEvents();
  // Enough to clear the home indicator. A screen that sits under the floating
  // tab pill (a tab screen, not a pushed one) wants roughly 80 instead.
  const bottomPadding = options?.bottomPadding ?? insets.bottom + TAB_BAR_CONTENT_INSET;

  const listProps = useCallback(
    (contentContainerStyle?: StyleProp<ViewStyle>) => ({
      ...panelEvents,
      style: headerHeight > 0 ? undefined : WAITING,
      onScroll: scrollHandler,
      scrollEventThrottle: 16,
      showsVerticalScrollIndicator: false,
      scrollIndicatorInsets: { top: headerHeight },
      contentContainerStyle: [
        { paddingTop: headerHeight, paddingBottom: bottomPadding },
        contentContainerStyle,
      ] as StyleProp<ViewStyle>,
    }),
    [panelEvents, scrollHandler, headerHeight, bottomPadding],
  );

  return {
    /** Spread onto <CollapsibleHeader>. */
    headerProps: { style: headerAnimatedStyle, onLayout: onHeaderLayout, headerRef },
    /** Spread onto the <UnderHeader> around the scroller. */
    underProps: { height: headerHeight, slide: translateY },
    /** Spread onto the Animated scroller; pass any extra content padding. */
    listProps,
    /** For RefreshControl's progressViewOffset. */
    refreshOffset: headerHeight,
    /** For what stands in for the list (loading, an error): below the header, and not before its height is known. */
    standInStyle: headerHeight > 0 ? { paddingTop: headerHeight } : WAITING,
    /** Measured header height, for anything positioned by hand. */
    headerHeight,
    /** Bring the header back — e.g. when focusing an input inside it. */
    showHeader,
    /** Raw offset, for mirroring into TabBarHideContext. */
    translateY,
  };
}
