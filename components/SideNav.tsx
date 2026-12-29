import React, { useCallback, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Focusable } from './Focusable';
import { Txt } from './Txt';
import { TVFocusGuideView } from '../lib/tv';
import { asideProps } from '../lib/remoteKeys';
import { useAuth } from '../contexts/AuthContext';
import { useTvTheme } from '../contexts/ThemeContext';
import { useFocusColors } from '../lib/useFocusColors';
import { withAlpha, type ThemeIconKey } from '../config/themes';
import { colors, spacing, OVERSCAN, NAV_RAIL_WIDTH, s } from '../config/theme';
import { t } from '../lib/i18n';
import { WORLD_CHANNELS_ENABLED } from '../lib/storefront';
import { GAMES_ENABLED } from '../lib/gameView';

export type NavKey = 'home' | 'videos' | 'shorts' | 'live' | 'stages' | 'tv' | 'music' | 'games' | 'search' | 'themes' | 'account';

export interface NavItem {
  key: NavKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** The theme's own drawing of this item, when the theme has one. */
  themeIcon?: ThemeIconKey;
}

const ALL_ITEMS: NavItem[] = [
  { key: 'home', label: 'Home', icon: 'home', themeIcon: 'home' },
  { key: 'videos', label: 'Videos', icon: 'film', themeIcon: 'videos' },
  // Vertical clips, opened in the up/down Shorts player.
  { key: 'shorts', label: 'Shorts', icon: 'phone-portrait-outline' },
  { key: 'live', label: 'Live', icon: 'radio', themeIcon: 'live' },
  { key: 'stages', label: 'Stages & Debates', icon: 'mic', themeIcon: 'stages' },
  { key: 'tv', label: 'Live TV', icon: 'tv', themeIcon: 'tv' },
  // No theme art: the theme packs' "audio" drawing is a microphone, which
  // reads as Stages. Same plain note the site's menu uses for Music.
  { key: 'music', label: 'Music & Radio', icon: 'musical-notes' },
  { key: 'games', label: 'Games', icon: 'game-controller' },
  { key: 'search', label: 'Search', icon: 'search', themeIcon: 'search' },
  { key: 'themes', label: 'Themes & language', icon: 'color-palette-outline', themeIcon: 'paint' },
  // Label is overridden with the signed-in name below — a nav that still says
  // "Sign in" after you have signed in is the most common way a TV app leaves
  // people unsure whether it worked.
  { key: 'account', label: 'Sign in', icon: 'person-circle-outline', themeIcon: 'profile' },
];

export const NAV_ITEMS = ALL_ITEMS.filter(
  (item) => (item.key !== 'tv' || WORLD_CHANNELS_ENABLED) && (item.key !== 'games' || GAMES_ENABLED),
);

/** Icon column geometry, shared by the brand mark and every row. */
const NAV_ICON_SIZE = s(24);
/** Left edge of the icons, measured from the screen edge. */
const NAV_ICON_LEFT = s(50);
// Eleven rows have to fit between the brand mark and the bottom safe line of a
// 540-high reference panel (446 dp). At 5 they needed 462 and the centred
// column climbed up into the logo.
const NAV_ITEM_PAD = s(4);
const NAV_ITEM_BORDER = s(2);
const NAV_ITEM_RADIUS = s(12);
const NAV_ITEM_SIZE = NAV_ICON_SIZE + 2 * (NAV_ITEM_PAD + NAV_ITEM_BORDER);
/** Focusable keeps a transparent 2dp ring slot around every row. */
const FOCUS_SLOT = s(2);
/** Where each row's Focusable starts, so the icon lands on NAV_ICON_LEFT. */
const NAV_ROW_LEFT = NAV_ICON_LEFT - NAV_ITEM_PAD - NAV_ITEM_BORDER - FOCUS_SLOT;

/** How wide the rail grows when focus enters it. */
// Wide enough for the longest label ("Themes & languages" and its translations).
const NAV_EXPANDED_WIDTH = s(300);
/** Room kept between the open rows and the panel's right edge. */
const NAV_EXPANDED_INSET = s(24);

export interface SideNavProps {
  active: NavKey;
  onSelect: (key: NavKey) => void;
}

/**
 * Left navigation.
 *
 * It expands as an OVERLAY rather than by taking layout width. Expanding in
 * flow would re-flow every rail to the right of it the instant focus enters the
 * nav, which on a TV means the thing the user was looking at slides sideways
 * because they pressed LEFT — the opposite of what pressing LEFT should do.
 * Content keeps a fixed `NAV_RAIL_WIDTH` gutter and the expanded panel floats
 * over it, dimming what it covers.
 *
 * The active item stays marked while focus is elsewhere. Focus is a cursor, not
 * a selection, and a nav that only shows where you *are* when you happen to be
 * standing in it tells you nothing while you are browsing.
 */
export function SideNav({ active, onSelect }: SideNavProps) {
  const { user, isSignedIn } = useAuth();
  const { theme } = useTvTheme();
  const focus = useFocusColors();
  const [expanded, setExpanded] = useState(false);
  const width = useRef(new Animated.Value(NAV_RAIL_WIDTH)).current;

  const animate = useCallback(
    (to: number) => {
      Animated.timing(width, {
        toValue: to,
        duration: 160,
        // Width cannot run on the native driver; the panel is small and this is
        // the only layout animation in the app.
        useNativeDriver: false,
      }).start();
    },
    [width],
  );

  const open = useCallback(() => {
    setExpanded(true);
    animate(NAV_EXPANDED_WIDTH);
  }, [animate]);

  const close = useCallback(() => {
    setExpanded(false);
    animate(NAV_RAIL_WIDTH);
  }, [animate]);

  return (
    <Animated.View style={[styles.wrapper, { width }]} pointerEvents="box-none" {...asideProps}>
      {expanded ? (
        // Open: one solid panel with a hard edge. The rows end inside it, so
        // the focused pill can never hang over the page behind the menu.
        <View style={[StyleSheet.absoluteFill, styles.panel, { backgroundColor: theme.page, borderColor: colors.border }]} />
      ) : (
        <LinearGradient
          colors={[withAlpha(theme.page, 0.98), withAlpha(theme.page, 0.97), withAlpha(theme.page, 0)]}
          locations={[0, 0.5, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      )}

      <TVFocusGuideView autoFocus style={[styles.list, expanded && styles.listExpanded]}>
        <View style={[styles.brand, !expanded && styles.brandCollapsed]}>
          {expanded ? (
            <Image
              source={require('../assets/riftn-wordmark.png')}
              style={styles.wordmark}
              resizeMode="contain"
              accessibilityLabel={t('Riftn TV')}
            />
          ) : (
            <Image
              source={require('../assets/riftn-mark.png')}
              style={styles.mark}
              resizeMode="contain"
              accessibilityLabel={t('Riftn TV')}
            />
          )}
        </View>

        {/* Auto margins centre the rows when there is room and fall to zero
            when there is not, so the column can never climb into the mark. */}
        <View style={styles.items}>
        {NAV_ITEMS.map((item) => {
          const isActive = item.key === active;
          const label =
            item.key === 'account' && isSignedIn
              ? user?.displayName || user?.username || t('Account')
              : t(item.label);
          return (
            <Focusable
              key={item.key}
              onPress={() => onSelect(item.key)}
              onFocus={open}
              onBlur={close}
              scaleOnFocus={false}
              ring={false}
              borderRadius={NAV_ITEM_RADIUS}
            >
              {(focused) => {
                const themed = item.themeIcon && theme.icons ? theme.icons[item.themeIcon] : null;
                return (
                <View
                  style={[
                    styles.item,
                    isActive && { borderColor: focus.ring },
                    focused && { backgroundColor: focus.fill, borderColor: focus.fill },
                  ]}
                >
                  {themed ? (
                    // The theme's own icon art, full colour. Dimmed when
                    // neither focused nor active, as the glyphs are greyed.
                    <Image
                      source={themed}
                      style={[styles.themeIcon, !focused && !isActive && styles.themeIconIdle]}
                      resizeMode="contain"
                    />
                  ) : (
                    <Ionicons
                      name={item.icon}
                      size={NAV_ICON_SIZE}
                      color={
                        focused
                          ? focus.onFill
                          : isActive
                            ? colors.foreground
                            : colors.mutedForeground
                      }
                    />
                  )}
                  {expanded && (
                    <Txt
                      variant="card"
                      numberOfLines={1}
                      color={
                        focused
                          ? focus.onFill
                          : isActive
                            ? colors.foreground
                            : colors.mutedForeground
                      }
                    >
                      {label}
                    </Txt>
                  )}
                  {/* Active state is a white edge, per the house system — and
                      unlike the thin left bar it replaces, a border around the
                      whole pill has nothing an overscanning panel can crop off
                      and leave meaningless. */}
                </View>
                );
              }}
            </Focusable>
          );
        })}
        </View>
      </TVFocusGuideView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    zIndex: 20,
  },
  list: {
    flex: 1,
    // Below the brand mark, which is pinned to the top safe line. Eight items
    // centred in the full height would run the first one into it.
    paddingTop: OVERSCAN.y + s(40),
    paddingBottom: OVERSCAN.y,
    // NAV_ICON_LEFT puts the icon's left edge just inside the 48dp safe line.
    paddingLeft: NAV_ROW_LEFT,
    // Leaves the closed rail exactly one square row wide, so the icon sits in
    // the middle of its row and under the brand mark.
    paddingRight: NAV_RAIL_WIDTH - NAV_ROW_LEFT - NAV_ITEM_SIZE - 2 * FOCUS_SLOT,
  },
  listExpanded: {
    paddingRight: NAV_EXPANDED_INSET,
  },
  panel: {
    borderRightWidth: s(1),
    borderTopRightRadius: s(16),
    borderBottomRightRadius: s(16),
  },
  items: {
    marginVertical: 'auto',
    gap: s(2),
  },
  brand: {
    // Short enough to leave a clear gap above the first row with nine items.
    height: s(40),
    justifyContent: 'center',
    position: 'absolute',
    top: OVERSCAN.y,
    // Same column as the icons below: the mark is centred over them, the
    // wordmark starts on their left edge.
    left: NAV_ICON_LEFT,
    minWidth: NAV_ICON_SIZE,
  },
  brandCollapsed: {
    width: NAV_ICON_SIZE,
    alignItems: 'center',
  },
  mark: {
    // The glyph is taller than wide; this keeps it the height of a nav icon.
    width: s(20),
    height: s(26),
  },
  wordmark: {
    width: s(92),
    height: s(27),
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    // Square when the rail is closed, so the selected edge reads as a tile
    // around the icon, not an oval.
    height: NAV_ITEM_SIZE,
    paddingHorizontal: NAV_ITEM_PAD,
    borderRadius: NAV_ITEM_RADIUS,
    // Reserved so the active border does not resize the row when it appears.
    borderWidth: NAV_ITEM_BORDER,
    borderColor: 'transparent',
  },
  themeIcon: {
    // A touch larger than the glyphs: the theme art is drawn with its own
    // padding, so at 24 it reads smaller than the Ionicons beside it.
    width: s(28),
    height: s(28),
    marginHorizontal: -s(2),
  },
  themeIconIdle: {
    opacity: 0.7,
  },
});
