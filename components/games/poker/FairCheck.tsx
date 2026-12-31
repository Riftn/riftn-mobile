import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import GlassModal from '../../ui/GlassModal';
import Icon from '../../ui/Icon';
import LoadErrorState from '../../ui/LoadErrorState';
import SheetTitle from '../../ui/SheetTitle';
import PageContentSkeleton from '../../common/PageContentSkeleton';
import { checkHand } from '../../../libs/poker/fair';
import { pokerFair, type PokerTable } from '../../../services/poker.service';
import { ownNumber } from './usePokerTable';

const RULES_URL = 'https://git.riftn.com/RiftnApps/mobile/src/branch/main/libs/poker';
const hex = (text: string) => bytesToHex(sha256(utf8ToBytes(text)));

/** Works the shuffle of the hand on the table out again, on this phone. */
export default function FairCheck({ table, signedIn, open, onClose }: { table: PokerTable; signedIn: boolean; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const number = table.hand?.number ?? 0, street = table.hand?.street;
  const { data, isLoadingError, refetch } = useQuery({ queryKey: ['poker-fair', table.id, number, street], queryFn: () => pokerFair(table.id, signedIn), enabled: open && !!number, placeholderData: (kept) => kept });
  const checked = data ? checkHand(hex, data, ownNumber(table.id, data.number)) : null;
  const rows: [boolean | null, string][] = checked ? [
    [checked.sealed, t('games.poker.fair.sealed')],
    [checked.seen, t('games.poker.fair.seen')],
    [checked.mine, t('games.poker.fair.mine')],
    [checked.dealt, t('games.poker.fair.dealt')],
    [checked.cards, t('games.poker.fair.cards')],
  ] : [];
  return (
    <GlassModal scrollable visible={open} onClose={onClose} presentation="bottom" maxHeight="80%">
      <View style={{ paddingBottom: 16 }}>
        <SheetTitle>{t('games.poker.fair.title', { n: data?.number ?? number })}</SheetTitle>
        {!data ? (isLoadingError ? <LoadErrorState compact onRetry={refetch} /> : <PageContentSkeleton section />) : (
          <View style={{ paddingHorizontal: 20 }}>
            {rows.filter(([ok]) => ok !== null).map(([ok, text], i) => (
              <View key={text} accessible accessibilityLabel={`${text}: ${ok ? t('games.poker.fair.yes') : t('games.poker.fair.no')}`} style={[styles.row, i > 0 && styles.line]}>
                <Icon name={ok ? 'Check' : 'X'} size={18} color={ok ? '#FFFFFF' : '#F87171'} />
                <Text style={styles.text}>{text}</Text>
              </View>
            ))}
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(RULES_URL)} style={styles.link}><Text style={styles.linkText}>{t('games.poker.fair.code')}</Text></Pressable>
          </View>
        )}
      </View>
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.14)' },
  text: { flex: 1, color: '#FFFFFF', fontSize: 14, lineHeight: 19 },
  link: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  linkText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' },
});
