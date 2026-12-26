import React from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { BADGE_CAP_SCALE, badgeArt, badgeShape, PREMIUM_TICK } from '../lib/badges';
import { useIsPremium } from '../lib/premium';
import { type } from '../config/theme';

/** Manrope: capital height, and how far the baseline lies below the middle of a line of text. */
const CAP_HEIGHT = 0.72;
const BASELINE_BELOW_MIDDLE = 0.383;

/**
 * The badge after a person's name, everywhere on the TV: the blue tick or the
 * animal badge, 1.27 capitals tall and standing on the name's line, as on the
 * site and the phone. Put it straight after the name's Txt in a centred row.
 * Nothing else may draw a badge beside a name (nameBadge.test.tsx).
 */
export function NameBadge({ address, tier, variant }: { address?: string | null; tier?: string | null; variant: keyof typeof type }) {
  const premium = useIsPremium(address);
  const source = premium ? PREMIUM_TICK : badgeArt(tier);
  if (!source) return null;
  const { fontSize } = type[variant];
  const { left, right, top, bottom } = badgeShape(premium ? null : tier);
  const height = fontSize * CAP_HEIGHT * BADGE_CAP_SCALE;
  const canvas = height / (bottom - top);
  return (
    <View
      style={{ width: canvas * (right - left), height, flexShrink: 0, transform: [{ translateY: fontSize * BASELINE_BELOW_MIDDLE - height / 2 }] }}
      accessibilityLabel={premium ? 'Premium' : tier ?? undefined}
    >
      <Image source={source} contentFit="contain" style={{ position: 'absolute', width: canvas, height: canvas, left: -canvas * left, top: -canvas * top }} />
    </View>
  );
}
