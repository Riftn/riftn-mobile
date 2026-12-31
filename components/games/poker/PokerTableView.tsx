import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import ScreenHeader from '../../ScreenHeader';
import PageContentSkeleton from '../../common/PageContentSkeleton';
import NameBadge from '../../common/NameBadge';
import EndBoard from '../EndBoard';
import Icon from '../../ui/Icon';
import LoadErrorState from '../../ui/LoadErrorState';
import { Collapsible, CollapsibleChevron } from '../../ui/Collapsible';
import { KitButton, PageEmpty, PageSection, ScenePane, useFlatPage, useSideGap } from '../../page/PageKit';
import { WEBSITE_LINK } from '../../../config/links';
import { useKeyboardOffset } from '../../../hooks/useKeyboardLayout';
import { isMissing } from '../../../libs/missing';
import { personName } from '../../../libs/person-name';
import { shareWithRef } from '../../../libs/shareRef';
import { spanText } from '../../../libs/short-span';
import { TAB_BAR_CONTENT_INSET } from '../../../navigation/tabBarLayout';
import { ScreenNames } from '../../../navigation/ScreenNames';
import { pokerAct, pokerBack, pokerClosedHere, pokerJoin, pokerLeave, pokerRemove, pokerStart, type PokerTable } from '../../../services/poker.service';
import FairCheck from './FairCheck';
import PokerActions from './PokerActions';
import PokerChat, { PokerStickers } from './PokerChat';
import PokerFelt, { seatName, useBadges } from './PokerFelt';
import { PokerClosedHere } from './PokerLobby';
import { usePokerTable, useRunOut, useSecondsTo } from './usePokerTable';
import { blindsText, gameName } from './words';

/** One line under the table when there is nothing to press. */
function useStatus(table: PokerTable, offset: number): string {
  const { t } = useTranslation();
  const { hand, seats, mySeat } = table;
  const next = useSecondsTo(hand && hand.street !== 'done' ? null : table.next.at, offset);
  const people = seats.filter((seat) => seat.address || seat.bot).length;
  if (table.status === 'closed') return t('games.poker.tableClosed');
  if (table.status === 'finished') return '';
  if (people < 2) return t('games.poker.waiting');
  if (table.format === 'tournament' && table.status === 'waiting') return table.youHost ? '' : t('games.poker.hostStarts');
  if (hand && hand.street !== 'done') {
    if (hand.turn === mySeat || !seats[hand.turn]) return '';
    return t('games.poker.waitingFor', { name: seatName(seats[hand.turn]) });
  }
  return next !== null ? t('games.poker.nextHand', { time: spanText({ second: Math.max(1, next) }) }) : '';
}

export default function PokerTableView({ id, wallet }: { id: string; wallet: string | null }) {
  const { t } = useTranslation();
  const { table, error, refetch, busy, run, dataUpdatedAt } = usePokerTable(id, wallet);
  const { board, settled } = useRunOut(table?.hand ?? null, !!table);
  if (table) return <Table {...{ table, wallet, busy, run, board, settled }} offset={table.serverTime - dataUpdatedAt} />;
  return (
    <>
      <ScreenHeader title={t('games.poker.title')} icon="arcade" />
      {pokerClosedHere(error) ? <PokerClosedHere />
        : isMissing(error) ? <PageEmpty icon="arcade" title={t('games.poker.notFound')} />
          : error ? <LoadErrorState art="arcade" onRetry={refetch} /> : <PageContentSkeleton style={{ marginTop: 80 }} />}
    </>
  );
}

function Table({ table, wallet, busy, run, offset, board, settled }: {
  table: PokerTable; wallet: string | null; busy: boolean; run: ReturnType<typeof usePokerTable>['run']; offset: number; board: number[]; settled: boolean;
}) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const keyboardOffset = useKeyboardOffset();
  const side = useSideGap();
  const flat = useFlatPage();
  const [password, setPassword] = useState('');
  const [checking, setChecking] = useState(false);
  const [managing, setManaging] = useState(false);
  const status = useStatus(table, offset);
  const { hand } = table;
  const me = table.mySeat === null ? null : table.seats[table.mySeat];
  const open = table.seats.filter((seat) => !seat.address && (!seat.bot || table.practice)).length;
  const started = table.format === 'tournament' && table.status !== 'waiting';
  const people = table.seats.filter((seat) => seat.address).length;
  const badgeOf = useBadges(useMemo(() => [...table.seats.map((seat) => seat.address), ...table.chat.map((line) => line.by)].filter((one): one is string => !!one), [table.chat, table.seats]));
  const backLeft = useSecondsTo(me?.backUntil, offset);
  const blindsLeft = useSecondsTo(table.nextBlinds?.at, offset);
  const outOfChips = !!me && !me.stack && settled && (!hand || hand.street === 'done') && table.status !== 'closed';
  const facts = [`${gameName(t, table.game)}, ${blindsText(table.small, table.big)}`,
    table.nextBlinds && blindsLeft !== null ? t('games.poker.nextBlinds', { blinds: blindsText(table.nextBlinds.small, table.nextBlinds.small * 2), time: `${Math.floor(blindsLeft / 60)}:${String(blindsLeft % 60).padStart(2, '0')}` }) : '',
  ];
  const url = `${WEBSITE_LINK}/arcade/poker?table=${table.id}`;
  const leave = () => void run(() => pokerLeave(table.id)).then((ok) => {
    if (!ok) return;
    if (navigation.canGoBack()) navigation.goBack(); else navigation.replace(ScreenNames.Poker);
  });

  let action: React.ReactElement | null = null;
  if (hand?.options) {
    action = <PokerActions table={table} hand={hand} busy={busy} onMove={(move) => void run(() => pokerAct(table.id, hand.number, move))} />;
  } else if (table.status === 'finished' && settled) {
    action = (
      <View>
        <ScenePane openStyle={{ marginBottom: 10 }} gutter={8}><Text style={styles.winner}>{t('games.poker.winner', { name: personName(table.winner, '') })}</Text></ScenePane>
        {table.youHost && people > 1 ? <KitButton disabled={busy} onPress={() => void run(() => pokerStart(table.id))} label={t('games.poker.playAgain')} /> : null}
      </View>
    );
  } else if (!me && table.status !== 'closed' && open > 0 && !started) {
    action = (
      <View style={{ gap: 8 }}>
        {table.locked && wallet ? (
          <TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" accessibilityLabel={t('games.poker.password')} placeholder={t('games.poker.password')} placeholderTextColor="#A1A1AA" style={styles.field} />
        ) : null}
        <KitButton disabled={busy} onPress={() => (wallet ? void run(() => pokerJoin(table.id, { password: password || undefined })) : navigation.navigate(ScreenNames.SignIn))} label={t('games.poker.sit')} />
      </View>
    );
  } else if (table.format === 'tournament' && table.status === 'waiting' && table.youHost && people > 1) {
    action = <KitButton disabled={busy} onPress={() => void run(() => pokerStart(table.id))} label={t('games.poker.start')} />;
  } else if (outOfChips && (table.format === 'open' || backLeft)) {
    action = <KitButton disabled={busy} onPress={() => void run(() => pokerBack(table.id))} label={table.format === 'open' ? t('games.poker.newChips') : t('games.poker.reenter', { time: spanText({ second: backLeft ?? 0 }) })} />;
  } else if (me?.away) {
    action = <KitButton disabled={busy} onPress={() => void run(() => pokerBack(table.id))} label={t('games.poker.imBack')} />;
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={keyboardOffset}>
      <ScreenHeader title={table.name} rightContent={(
        <View style={styles.head}>
          {table.practice ? null : (
            <Pressable accessibilityRole="button" accessibilityLabel={t('games.poker.invite')} hitSlop={4} onPress={() => void shareWithRef({ url, message: `${table.name} ${url}` }).catch(() => undefined)} style={styles.headKey}><Icon name="Share" size={18} color="#FFFFFF" /></Pressable>
          )}
          {me ? <Pressable accessibilityRole="button" disabled={busy} onPress={leave} hitSlop={4} style={styles.headKey}><Text style={styles.leave}>{t('games.poker.leave')}</Text></Pressable> : null}
        </View>
      )} />
      <ScrollView contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }} keyboardShouldPersistTaps="handled">
        <PokerFelt table={table} board={board} settled={settled} offset={offset} badgeOf={badgeOf} facts={facts} />
        <View style={[styles.under, { marginHorizontal: side }]}>
          <View style={styles.action}>
            {action ?? (status ? <View style={!flat && { marginBottom: -10 }}><ScenePane gutter={8}><Text accessibilityLiveRegion="polite" style={styles.status}>{status}</Text></ScenePane></View> : null)}
          </View>
          {me ? <PokerStickers id={table.id} busy={busy} run={run} /> : null}
        </View>
        {me || hand || table.chat.length ? (
          <PageSection title={t('games.poker.chat')} action={hand ? (
            <Pressable accessibilityRole="button" hitSlop={12} onPress={() => setChecking(true)}><Text style={styles.shuffle}>{t('games.poker.shuffle')}</Text></Pressable>
          ) : undefined}>
            <PokerChat table={table} busy={busy} run={run} badgeOf={badgeOf} />
            {table.status === 'finished' && settled ? <EndBoard game="poker" match={`${table.id}-${hand?.number ?? 0}`} style={{ marginTop: 16 }} /> : null}
          </PageSection>
        ) : null}
        {table.youHost && people > 1 ? (
          <PageSection>
            <Pressable onPress={() => setManaging((now) => !now)} accessibilityRole="button" accessibilityState={{ expanded: managing }} style={styles.person}>
              <Text className="text-theme-neutrals-100" style={[styles.shuffle, { flex: 1, textDecorationLine: 'none' }]}>{t('games.poker.players')}</Text>
              <CollapsibleChevron open={managing} color="#A1A1AA" />
            </Pressable>
            <Collapsible open={managing}>
              {table.seats.filter((seat) => seat.address && seat.address !== me?.address).map((seat) => (
                <View key={seat.address} style={styles.person}>
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={styles.personName} numberOfLines={1}>{seatName(seat)}</Text>
                    <NameBadge address={seat.address} badge={badgeOf(seat.address)} size={14} lineHeight={19} />
                  </View>
                  <Pressable accessibilityRole="button" disabled={busy} accessibilityLabel={t('games.poker.remove', { name: seatName(seat) })} onPress={() => void run(() => pokerRemove(table.id, seat.address!))} style={styles.headKey}><Icon name="X" size={18} color="#FFFFFF" /></Pressable>
                </View>
              ))}
            </Collapsible>
          </PageSection>
        ) : null}
      </ScrollView>
      <FairCheck table={table} signedIn={!!wallet} open={checking} onClose={() => setChecking(false)} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center' },
  headKey: { minWidth: 40, minHeight: 40, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  leave: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  under: { gap: 8, marginTop: 8, marginBottom: 12 },
  action: { minHeight: 46, justifyContent: 'flex-end' },
  status: { color: '#FFFFFF', fontSize: 14, lineHeight: 20, fontWeight: '500', textAlign: 'center' },
  winner: { color: '#FFFFFF', fontSize: 16, lineHeight: 22, fontWeight: '700', textAlign: 'center' },
  field: { minHeight: 46, borderRadius: 12, paddingHorizontal: 12, fontSize: 14, color: '#FFFFFF', backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  shuffle: { color: '#FFFFFF', fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' },
  person: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  personName: { color: '#FFFFFF', fontSize: 14, lineHeight: 19, fontWeight: '600', flexShrink: 1 },
});
