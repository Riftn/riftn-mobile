import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Focusable } from './Focusable';
import { Txt } from './Txt';
import { useFocusColors } from '../lib/useFocusColors';
import { useTvTheme } from '../contexts/ThemeContext';
import { withAlpha } from '../config/themes';
import { Badge } from './Badge';
import { colors, radius, spacing, STAGE_INSET, s } from '../config/theme';
import { formatCount, viewsLabel } from '../lib/format';
import { t } from '../lib/i18n';
import { useTranslatedTitle } from '../lib/translateTitle';

export interface HeroAction {
  label: string;
  onPress: () => void;
  autoFocus?: boolean;
}

export interface HeroProps {
  title: string;
  description?: string;
  imageUrl?: string;
  creator?: string;
  views?: number;
  live?: boolean;
  actions: HeroAction[];
}

/**
 * The masthead.
 *
 * It is a STILL, and that is a finding rather than a shortcut: the CDN has no
 * `previews/<tokenId>.mp4` for current posts (checked against production — the
 * path 404s), so the autoplaying backdrop this layout is usually built around
 * has nothing to play. Wiring one anyway would give every fresh install a
 * silent, permanent video error on the first screen it draws. If preview clips
 * start being generated, this is the one component that needs to change.
 *
 * The scrim is two gradients, not one. A single bottom-up fade leaves title
 * text sitting on whatever the left third of the frame happens to be; the
 * left-to-right pass guarantees the text column has something dark under it
 * regardless of the artwork.
 */
export function Hero({
  title,
  description,
  imageUrl,
  creator,
  views,
  live,
  actions,
}: HeroProps) {
  const shownTitle = useTranslatedTitle(title);
  const { height } = useWindowDimensions();
  const { theme } = useTvTheme();
  const focus = useFocusColors();
  // Just over half the panel. Tall enough to feel like a masthead, short enough
  // that the first rail peeks in underneath and signals that the page scrolls.
  const heroHeight = Math.round(height * 0.56);

  return (
    <View style={[styles.wrapper, { height: heroHeight, backgroundColor: theme.page }]}>
      {/* On a themed TV the page below the masthead is the theme's scene, a
          little lighter than the solid page colour the masthead fades into.
          This tail carries the fade on past the bottom edge so the two meet
          without a line. Rails render after the hero and paint over it. */}
      {!!theme.backdrop && (
        <LinearGradient
          colors={[theme.page, withAlpha(theme.page, 0)]}
          style={styles.tail}
          pointerEvents="none"
        />
      )}
      {!!imageUrl && (
        <Image
          source={{ uri: imageUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={220}
        />
      )}

      <LinearGradient
        colors={[withAlpha(theme.page, 0.95), withAlpha(theme.page, 0.55), withAlpha(theme.page, 0.05)]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={[withAlpha(theme.page, 0), withAlpha(theme.page, 0.65), theme.page]}
        locations={[0.35, 0.78, 1]}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.content}>
        {live && (
          <View style={styles.badgeRow}>
            <Badge label={t('Live now')} tone="live" />
          </View>
        )}

        <Txt variant="hero" numberOfLines={2}>
          {shownTitle}
        </Txt>

        {(!!creator || !!views) && (
          <Txt variant="body" numberOfLines={1} color={colors.neutrals[300]}>
            {[creator, views ? viewsLabel(views) : null].filter(Boolean).join('  ·  ')}
          </Txt>
        )}

        {!!description && (
          <Txt variant="body" color={colors.neutrals[300]} numberOfLines={1} style={styles.description}>
            {description}
          </Txt>
        )}

        <View style={styles.actions}>
          {actions.map((action) => (
            <Focusable
              alignContent
              key={action.label}
              onPress={action.onPress}
              autoFocus={action.autoFocus}
              scaleOnFocus={false}
              ring={false}
              borderRadius={radius.button}
            >
              {(focused) => (
                <View style={[styles.button, focused && { backgroundColor: focus.fill, borderColor: focus.fill }]}>
                  <Txt
                    variant="card"
                    color={focused ? focus.onFill : colors.foreground}
                  >
                    {action.label}
                  </Txt>
                </View>
              )}
            </Focusable>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    backgroundColor: colors.neutrals[900],
  },
  tail: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '100%',
    height: s(160),
  },
  content: {
    position: 'absolute',
    left: STAGE_INSET,
    bottom: spacing.xxl,
    // Never the full width. Long titles running under the artwork's subject is
    // the thing that makes a hero look like a stock template.
    maxWidth: '52%',
    gap: spacing.xs,
  },
  badgeRow: {
    flexDirection: 'row',
    marginBottom: spacing.xs,
  },
  description: {
    marginTop: spacing.xs,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  button: {
    paddingHorizontal: spacing.lg,
    paddingVertical: s(12),
    borderRadius: radius.button,
    backgroundColor: colors.control,
    borderWidth: s(2),
    borderColor: colors.border,
    minWidth: s(150),
    alignItems: 'center',
  },
});
