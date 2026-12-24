import React, { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Txt } from './Txt';
import { Avatar } from './Avatar';
import { Focusable } from './Focusable';
import { COMMENTS_PANEL_WIDTH } from './CommentsPanel';
import { badgeArt, badgeTierFor } from '../lib/badges';
import { formatCount } from '../lib/format';
import type { LiveAudience } from '../services/live.service';
import { colors, radius, spacing, OVERSCAN, s } from '../config/theme';
import { t } from '../lib/i18n';

/**
 * Who is in the live right now, in the same column the comments use. People
 * who are not signed in have no name to show, so they are only counted.
 * Every row takes focus because on a remote that is what scrolls the list.
 */
export function WatchersPanel({ audience, failed }: { audience?: LiveAudience; failed?: boolean }) {
  const people = audience?.here ?? [];
  const others = Math.max(0, (audience?.watching ?? 0) - people.length);
  // Only the first list takes the remote. Someone joining later goes on top
  // without pulling the ring away from the row being read.
  const listed = useRef(false);
  useEffect(() => { if (people.length) listed.current = true; }, [people.length]);
  const note = !audience
    ? failed ? t('Could not load who is watching.') : t('Loading…')
    : !people.length && !others ? t('Nobody is watching yet.') : '';

  return (
    <View style={styles.panel}>
      <Txt variant="rail" color={colors.neutrals[300]} style={styles.heading}>
        {t('{n} watching', { n: formatCount(audience?.watching ?? 0) })}
      </Txt>
      {!!note && <Txt variant="body" color={colors.neutrals[300]}>{note}</Txt>}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        {people.map((person, index) => {
          const tier = badgeTierFor(person);
          return (
            <Focusable
              key={person.address ?? index}
              autoFocus={index === 0 && !listed.current}
              scaleOnFocus={false}
              borderRadius={radius.md}
              style={styles.row}
            >
              <View style={styles.rowInner}>
                <Avatar uri={person.avatarImageUrl} size={s(44)} />
                <View style={styles.body}>
                  <View style={styles.nameRow}>
                    <Txt variant="body" numberOfLines={1} style={styles.name}>
                      {person.displayName || person.username || t('Viewer')}
                    </Txt>
                    {!!badgeArt(tier) && (
                      <Image source={badgeArt(tier)} style={badgeStyle} contentFit="contain" accessibilityLabel={tier ?? undefined} />
                    )}
                  </View>
                  {!!person.username && (
                    <Txt variant="meta" color={colors.neutrals[300]} numberOfLines={1}>{`@${person.username}`}</Txt>
                  )}
                </View>
              </View>
            </Focusable>
          );
        })}
        {others > 0 && (
          <Txt variant="meta" color={colors.neutrals[300]} style={styles.others}>
            {t('{n} more not signed in', { n: formatCount(others) })}
          </Txt>
        )}
      </ScrollView>
    </View>
  );
}

const badgeStyle = { width: s(20), height: s(20) } as const;

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    top: OVERSCAN.y,
    right: OVERSCAN.x,
    bottom: OVERSCAN.y,
    width: COMMENTS_PANEL_WIDTH,
    backgroundColor: 'rgba(1,3,5,0.88)',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  heading: {
    marginBottom: spacing.sm,
  },
  list: {
    paddingBottom: spacing.lg,
  },
  row: {
    marginBottom: spacing.sm,
  },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  body: {
    flex: 1,
    gap: s(2),
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
  },
  name: {
    flexShrink: 1,
  },
  others: {
    paddingHorizontal: spacing.sm,
  },
});
