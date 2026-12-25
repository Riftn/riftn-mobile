import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSurface } from '../lib/useSurface';
import { Focusable } from './Focusable';
import { Txt } from './Txt';
import { Avatar, type AvatarRing } from './Avatar';
import { formatCount } from '../lib/format';
import { colors, radius, spacing, cardSize, s } from '../config/theme';
import type { AccountInfo } from '../services/user.service';
import { t } from '../lib/i18n';

export interface AccountCardProps {
  account: AccountInfo;
  width?: number;
  onPress?: () => void;
  onFocus?: () => void;
  autoFocus?: boolean;
  /** Live / Moment ring round the face. */
  ring?: AvatarRing;
}

/**
 * A person, in the same rail geometry as everything else.
 *
 * The avatar is a rounded square (one shape everywhere) at the top of a square tile rather than filling it.
 * Filling reads as a poster — the same shape as a video — and in a rail that
 * mixes accounts and content, two things that look identical and behave
 * differently is the one confusion worth spending space to avoid.
 */
export function AccountCard({
  account,
  width = cardSize.square.width,
  onPress,
  onFocus,
  autoFocus,
  ring = null,
}: AccountCardProps) {
  const surface = useSurface();
  const name = account.displayName || account.username || 'Creator';

  return (
    <Focusable alignContent onPress={onPress} onFocus={onFocus} autoFocus={autoFocus} borderRadius={radius.md}>
      {(focused) => (
        <View style={{ width }}>
          <View style={[styles.plate, { width, height: width, borderRadius: surface.corner(radius.md) }, surface.rim]}>
            <Avatar uri={account.avatarImageUrl} size={Math.round(width * 0.6)} ring={ring} />
          </View>

          <View style={styles.meta}>
            <Txt
              variant="card"
              numberOfLines={1}
              color={focused ? colors.foreground : colors.neutrals[200]}
            >
              {name}
            </Txt>
            <Txt variant="meta" color={colors.mutedForeground} numberOfLines={1}>
              {t('{n} followers', { n: formatCount(account.followers ?? 0) })}
            </Txt>
          </View>
        </View>
      )}
    </Focusable>
  );
}

const styles = StyleSheet.create({
  plate: {
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderWidth: s(2),
    borderColor: 'transparent',
  },
  meta: {
    paddingTop: spacing.sm,
    gap: s(2),
    minHeight: s(56),
    alignItems: 'center',
  },
});
