import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery } from '@tanstack/react-query';
import Avatar from '../../common/Avatar';
import PageContentSkeleton from '../../common/PageContentSkeleton';
import GlassModal from '../../ui/GlassModal';
import Icon from '../../ui/Icon';
import LoadErrorState from '../../ui/LoadErrorState';
import SheetTitle from '../../ui/SheetTitle';
import { Collapsible, CollapsibleChevron } from '../../ui/Collapsible';
import { KitButton, PageEmpty, PageSection, PageTabs, useSideGap } from '../../page/PageKit';
import { badgeImage, getAvatarUrl } from '../../../libs/misc';
import { personName } from '../../../libs/person-name';
import { pollLoaded } from '../../../libs/poll-loaded';
import { toastError } from '../../../libs/toast';
import { ScreenNames } from '../../../navigation/ScreenNames';
import { pokerClosedHere, pokerCreate, pokerRooms, type PokerCreate, type PokerRoom, type PokerRooms } from '../../../services/poker.service';
import { blindsText, gameName } from './words';

/** Where the law keeps card games like this one closed. */
export function PokerClosedHere() {
  const { t } = useTranslation();
  return <PageEmpty icon="arcade" title={t('games.poker.closedHere')} />;
}

function RoomRow({ room, first, onOpen }: { room: PokerRoom; first: boolean; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const badge = badgeImage(room.badge);
  return (
    <Pressable onPress={() => onOpen(room.id)} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <View style={[styles.room, !first && styles.line]}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={styles.name}>
            <Text className="text-theme-neutrals-100" style={styles.title} numberOfLines={1}>{room.name}</Text>
            {room.locked ? <Icon name="Lock" size={13} color="#A1A1AA" accessibilityLabel={t('games.poker.locked')} /> : null}
            {badge ? <Image source={badge} accessibilityLabel={room.badge!} style={styles.badge} contentFit="contain" /> : null}
          </View>
          <Text style={styles.sub} numberOfLines={1}>
            {`${gameName(t, room.game)}, ${blindsText(room.small, room.big)}${room.format === 'tournament' ? `, ${t('games.poker.tournament').toLowerCase()}` : ''}`}
          </Text>
        </View>
        <View style={{ flexDirection: 'row' }}>
          {room.players.slice(0, 4).map((person, i) => <View key={person.address} style={i ? { marginStart: -6 } : null}><Avatar uri={getAvatarUrl(person.avatarImageUrl, 28)} size={28} name={personName(person, '')} /></View>)}
        </View>
        <Text style={styles.count}>{t('games.poker.seatsOf', { n: room.seated, all: room.seats })}</Text>
      </View>
    </Pressable>
  );
}

const FREE = 'none';

function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string; icon?: React.ReactNode }[]; onChange: (id: T) => void }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.label}>{label}</Text>
      <PageTabs tabs={options} value={value} onChange={onChange} style={{ paddingHorizontal: 20 }} />
    </View>
  );
}

function OpenRoom({ rooms, busy, onCreate }: { rooms: PokerRooms; busy: boolean; onCreate: (body: PokerCreate) => void }) {
  const { t } = useTranslation();
  const [room, setRoom] = useState<PokerCreate>({ name: '', game: 'holdem', format: 'open', small: 50, reentries: 2, badge: null, password: '' });
  const set = (part: Partial<PokerCreate>) => setRoom((now) => ({ ...now, ...part }));
  const field = (value: string, words: string, onChange: (next: string) => void, max: number, secret = false) => (
    <TextInput value={value} onChangeText={onChange} maxLength={max} secureTextEntry={secret} autoCapitalize={secret ? 'none' : 'sentences'} accessibilityLabel={words} placeholder={words} placeholderTextColor="#A1A1AA" style={styles.field} />
  );
  return (
    <View style={{ gap: 14, paddingBottom: 20 }}>
      <SheetTitle>{t('games.poker.openRoom')}</SheetTitle>
      {field(room.name!, t('games.poker.roomName'), (name) => set({ name }), 30)}
      <Pick label={t('games.poker.game')} value={room.game!} onChange={(game) => set({ game })} options={[{ id: 'holdem', label: gameName(t, 'holdem') }, { id: 'omaha', label: gameName(t, 'omaha') }]} />
      <Pick label={t('games.poker.kind')} value={room.format!} onChange={(format) => set({ format })} options={[{ id: 'open', label: t('games.poker.openTable') }, { id: 'tournament', label: t('games.poker.tournament') }]} />
      {room.format === 'tournament' ? <Pick label={t('games.poker.reentries')} value={String(room.reentries)} onChange={(n) => set({ reentries: Number(n) })} options={['0', '1', '2', '3'].map((n) => ({ id: n, label: n }))} /> : null}
      <Pick label={t('games.poker.blinds')} value={String(room.small)} onChange={(small) => set({ small: Number(small) })} options={rooms.blinds.map((small) => ({ id: String(small), label: blindsText(small, small * 2) }))} />
      <Pick label={t('games.poker.badge')} value={room.badge ?? FREE} onChange={(badge) => set({ badge: badge === FREE ? null : badge })}
        options={[{ id: FREE, label: t('games.poker.anyone') }, ...rooms.badges.map((tier) => ({ id: tier, label: tier, icon: badgeImage(tier) ? <Image source={badgeImage(tier)} style={styles.badge} contentFit="contain" /> : undefined }))]} />
      {field(room.password!, t('games.poker.passwordOptional'), (password) => set({ password }), 40, true)}
      <KitButton style={{ marginHorizontal: 20 }} disabled={busy} onPress={() => onCreate({ ...room, name: room.name?.trim() || undefined, password: room.password?.trim() || undefined })} label={t('games.poker.openRoom')} />
    </View>
  );
}

export default function PokerLobby({ wallet, onOpen }: { wallet: string | null; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const focused = useIsFocused();
  const side = useSideGap();
  const [opening, setOpening] = useState(false);
  const [rules, setRules] = useState(false);
  const { data, error, isLoadingError, refetch } = useQuery({
    queryKey: ['poker-rooms', wallet], queryFn: () => pokerRooms(!!wallet), refetchInterval: pollLoaded(focused ? 5000 : false),
    retry: (count, problem) => !pokerClosedHere(problem) && count < 2,
  });
  const create = useMutation({
    mutationFn: (body: PokerCreate) => pokerCreate(body),
    onSuccess: ({ table }) => { setOpening(false); onOpen(table.id); },
    onError: (problem) => { toastError(problem instanceof Error ? problem.message : String(problem)); void refetch(); },
  });
  const signedIn = (work: () => void) => (wallet ? work() : navigation.navigate(ScreenNames.SignIn));
  if (pokerClosedHere(error)) return <PokerClosedHere />;

  const full = !!data && data.rooms.length >= data.limit;
  const mine = data?.mine;
  return (
    <View>
      <PageSection title={t('games.poker.rooms')} rows>
        {!data ? (isLoadingError ? <LoadErrorState compact onRetry={refetch} /> : <PageContentSkeleton section style={{ paddingHorizontal: 0 }} />) : null}
        {data?.rooms.map((room, i) => <RoomRow key={room.id} room={room} first={!i} onOpen={onOpen} />)}
        {data && !data.rooms.length ? <Text style={styles.note}>{t('games.poker.noRooms')}</Text> : null}
        {full ? <Text style={styles.note}>{t('games.poker.full')}</Text> : null}
      </PageSection>
      <View style={{ marginHorizontal: side, marginVertical: 12, gap: 8 }}>
        {mine ? <KitButton onPress={() => onOpen(mine)} label={t('games.poker.backToTable')} /> : (
          <>
            {full ? null : <KitButton disabled={!data} onPress={() => signedIn(() => setOpening(true))} label={t('games.poker.openRoom')} />}
            <KitButton variant="quiet" disabled={create.isPending} onPress={() => signedIn(() => create.mutate({ practice: true }))} label={t('games.poker.practice')} />
          </>
        )}
      </View>
      <PageSection>
        <Pressable onPress={() => setRules((now) => !now)} accessibilityRole="button" accessibilityState={{ expanded: rules }} style={styles.rulesHead}>
          <Text className="text-theme-neutrals-100" style={[styles.title, { flex: 1 }]}>{t('games.poker.rulesTitle')}</Text>
          <CollapsibleChevron open={rules} color="#A1A1AA" />
        </Pressable>
        <Collapsible open={rules}>
          <View style={{ gap: 8, paddingTop: 8 }}>
            {[t('games.poker.rules1'), t('games.poker.rules2'), t('games.poker.rules3'), t('games.poker.rules4')].map((rule) => <Text key={rule} style={styles.rule}>{rule}</Text>)}
          </View>
        </Collapsible>
      </PageSection>
      <GlassModal scrollable visible={opening && !!data} onClose={() => setOpening(false)} presentation="bottom" maxHeight="90%">
        {data ? <OpenRoom rooms={data} busy={create.isPending} onCreate={(body) => create.mutate(body)} /> : null}
      </GlassModal>
    </View>
  );
}

const styles = StyleSheet.create({
  room: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.14)' },
  name: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  badge: { width: 16, height: 16 },
  title: { fontSize: 14, lineHeight: 19, fontWeight: '600', flexShrink: 1 },
  sub: { color: '#A1A1AA', fontSize: 13, lineHeight: 17 },
  count: { color: '#A1A1AA', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  note: { color: '#A1A1AA', fontSize: 14, lineHeight: 20, paddingVertical: 10 },
  label: { color: '#FFFFFF', fontSize: 14, fontWeight: '600', paddingHorizontal: 20 },
  field: { marginHorizontal: 20, minHeight: 46, borderRadius: 12, paddingHorizontal: 12, fontSize: 14, color: '#FFFFFF', backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  rulesHead: { minHeight: 28, flexDirection: 'row', alignItems: 'center' },
  rule: { color: '#A1A1AA', fontSize: 13, lineHeight: 19 },
});
