import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusColors } from '../lib/useFocusColors';
import { useSurface } from '../lib/useSurface';
import { Focusable } from './Focusable';
import { Badge } from './Badge';
import { Txt } from './Txt';
import { colors, radius, spacing, cardSize, s } from '../config/theme';
import { formatCount, duration, viewsLabel } from '../lib/format';
import { t } from '../lib/i18n';
import { useTranslatedTitle } from '../lib/translateTitle';

export interface PosterCardProps {
  title: string;
  imageUrl?: string;
  /** Bottom-left overlay: "4:31". Omitted when zero. */
  durationSeconds?: number;
  progress?: number;
  /** Top-left overlay. */
  live?: boolean;
  /** Top-left label when not live, e.g. "Debate" or "Coming up". */
  tag?: string;
  /** Drawn instead of the plain placeholder when there is no image. */
  fallback?: React.ReactNode;
  subtitle?: string;
  views?: number;
  width?: number;
  height?: number;
  onPress?: () => void;
  onFocus?: () => void;
  autoFocus?: boolean;
  /** A post or stream title someone wrote: shown in the app language. */
  translate?: boolean;
  fixedEdge?: boolean;
}

/**
 * The standard 16:9 tile — one video, one stream, one replay.
 *
 * The title sits BELOW the artwork rather than over it. Overlaid titles look
 * better in a mock and fail in the field, because the artwork is a frame from
 * someone else's video and half of them are bright: white text over an
 * unpredictable frame is a contrast lottery, and there is no hover state on a
 * TV to recover from a losing ticket.
 */
export function PosterCard({
  title,
  imageUrl,
  durationSeconds,
  progress,
  live,
  tag,
  fallback,
  subtitle,
  views,
  width = cardSize.wide.width,
  height = cardSize.wide.height,
  onPress,
  onFocus,
  autoFocus,
  translate,
  fixedEdge = false,
}: PosterCardProps) {
  const shownTitle = useTranslatedTitle(title, !!translate);
  const durationLabel = duration(durationSeconds);
  const surface = useSurface();
  const focus = useFocusColors();

  return (
    <Focusable alignContent ring={!fixedEdge} scaleOnFocus={!fixedEdge} onPress={onPress} onFocus={onFocus} autoFocus={autoFocus} borderRadius={radius.md}>
      {(focused) => (
        <View style={{ width }}>
          <View style={[styles.art, { width, height, borderRadius: surface.corner(radius.md) }, surface.rim]}>
            {imageUrl ? (
              <Image
                source={{ uri: imageUrl }}
                style={StyleSheet.absoluteFill}
                contentFit={height > width ? "contain" : "cover"}
                // A TV redraws the same rails all evening; caching in memory as
                // well as on disk keeps re-entry to the home screen instant.
                cachePolicy="memory-disk"
                transition={160}
              />
            ) : fallback ? (
              <View style={StyleSheet.absoluteFill}>{fallback}</View>
            ) : (
              <View style={styles.placeholder}>
                <Image
                  source={require('../assets/riftn-mark.png')}
                  style={styles.placeholderMark}
                  contentFit="contain"
                  tintColor={colors.dimForeground}
                />
              </View>
            )}

            {(live || !!tag) && (
              <View style={styles.topLeft}>
                <Badge label={live ? t('Live') : (tag as string)} tone={live ? 'live' : 'default'} />
              </View>
            )}
            {!live && !!durationLabel && (
              <View style={styles.bottomRight}>
                <Badge label={durationLabel} />
              </View>
            )}
            {!!progress && progress > 0 && (
              <View style={styles.track}>
                <View style={{ height: '100%', width: `${Math.min(1, progress) * 100}%`, backgroundColor: colors.foreground }} />
              </View>
            )}
            {fixedEdge && focused && (
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, {
                borderWidth: s(3), borderColor: focus.ring, borderRadius: surface.corner(radius.md),
              }]} />
            )}
          </View>

          <View style={styles.meta}>
            <Txt
              variant="card"
              numberOfLines={2}
              color={focused ? colors.foreground : colors.neutrals[200]}
            >
              {shownTitle}
            </Txt>
            {(!!subtitle || !!views) && (
              <Txt variant="meta" color={colors.mutedForeground} numberOfLines={1}>
                {[subtitle, views ? viewsLabel(views) : null]
                  .filter(Boolean)
                  .join('  ·  ')}
              </Txt>
            )}
          </View>
        </View>
      )}
    </Focusable>
  );
}

const styles = StyleSheet.create({
  art: {
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.neutrals[800],
  },
  placeholderMark: {
    width: s(18),
    height: s(24),
    opacity: 0.6,
  },
  placeholder: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.neutrals[800],
  },
  topLeft: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
  },
  bottomRight: {
    position: 'absolute',
    bottom: spacing.sm + s(2),
    right: spacing.sm,
  },
  track: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    bottom: s(4),
    height: s(3),
    backgroundColor: 'rgba(255,255,255,0.32)',
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  meta: {
    paddingBottom: spacing.sm,
    paddingTop: spacing.sm,
    // The focus ring goes round the words too, so they keep off its edges.
    paddingHorizontal: spacing.sm,
    gap: 2,
    minHeight: s(58),
  },
});
