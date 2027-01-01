import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import Avatar from '../common/Avatar';
import NameBadge from '../common/NameBadge';
import { useAuth } from '../../context/AuthContext';
import { endBoard } from '../../libs/end-board';
import { getBadgeUrlFor } from '../../libs/misc';
import { personName } from '../../libs/person-name';

/** The leaderboard under a finished game. `match` asks again when another one ends. */
export default function EndBoard({ game, match, style }: { game: string; match: string; style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const wallet = (user?.walletAddress || user?.address)?.toLowerCase() ?? null;
  const { data } = useQuery({ queryKey: ['arcade-end-board', game, match, wallet], queryFn: () => endBoard(t, game, wallet), retry: 1 });
  if (!data) return null;
  return (
    <View style={style}>
      <Text className="text-theme-neutrals-100" style={styles.title}>{data.title}</Text>
      {data.rows.map(row => {
        const name = personName(row.player);
        return (
          <View key={row.rank} style={[styles.row, row.you && styles.you, row.apart && styles.apart]}>
            <Text className="text-theme-neutrals-400" style={styles.rank}>{row.rank}</Text>
            <Avatar uri={row.player.avatarImageUrl ?? undefined} size={28} name={name} />
            <View style={styles.who}>
              <Text className="text-theme-neutrals-100" style={styles.name} numberOfLines={1}>{name}</Text>
              <NameBadge address={row.player.address} badge={getBadgeUrlFor(row.player)} size={14} lineHeight={20} />
            </View>
            <Text className="text-theme-neutrals-100" style={styles.value}>{row.value}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 14, fontWeight: '600', marginBottom: 8 },
  row: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, borderRadius: 8 },
  you: { backgroundColor: 'rgba(255,255,255,0.1)' },
  apart: { marginTop: 6 },
  rank: { width: 20, textAlign: 'center', fontSize: 13, fontVariant: ['tabular-nums'] },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  name: { flexShrink: 1, fontSize: 14, fontWeight: '600' },
  value: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
