import { spanText } from '../libs/short-span';
/**
 * StreamWichScreen
 * ================
 * Native twin of riftn-web /arcade/streamwich: SillyCoin for streamers. Every
 * second you stream on Riftn earns a coin (times your boosts). The server
 * counts it from the stream's own start and end and pays every minute while
 * at least one other person is watching; a new streamer's first 10 hours live
 * pay even with nobody there (riftn-backend src/streamwich).
 *
 * Coins buy boosts, four skins (Classic, Paper, Neon, Synthwave) and snacks
 * for your stream pet any time, and can be sent to anyone. Transfer
 * notifications start off. Coins have no value: no token, no wallet.
 *
 * The screen wears the skin you picked in every theme; every colour is hsla
 * so the System Light tone pass leaves it alone.
 */
import React, { useEffect, useMemo, useState } from 'react';
import LoadErrorState from '../components/ui/LoadErrorState';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient as Fill } from 'expo-linear-gradient';
import Icon from '../components/ui/Icon';
import CustomSwitch from '../components/ui/CustomSwitch';
import SwitchLine from '../components/ui/SwitchLine';
import PersonAvatar from '../components/common/PersonAvatar';
import ScreenHeader from '../components/ScreenHeader';
import ArcadeShareSheet from '../components/games/ArcadeShareSheet';
import PetSprite from '../components/Pet/PetSprite';
import { SandwichArt, SKIN_ORDER, SW_SKINS, skinOf, type SwSkin } from '../components/games/streamwichSkins';
import { ScreenNames } from '../navigation/ScreenNames';
import { useAuth } from '../context/AuthContext';
import { toastError, toastSuccess } from '../libs/toast';
import { formatCount } from '../libs/format-count';
import { getMyPet } from '../services/stream-pet.service';
import {
  streamWichFeedPet, streamWichSend, streamWichSetTransferNotifications, streamWichSkin, streamWichState, streamWichUpgrade,
  type GamePlayer, type StreamWichMe, type StreamWichSkin, type StreamWichState, type StreamWichUpgradeKind,
} from '../services/games.service';
import PageContentSkeleton from '../components/common/PageContentSkeleton';
import { personName, personHandle } from "../libs/person-name";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import { pollLoaded } from "../libs/poll-loaded";

const NOTE_MAX = 80;
/** Text outside the game card follows the theme (the tone pass flips this grey). */
const SOFT = '#A1A1AA';
const LIVE_DOT = 'hsla(0, 100%, 62%, 1)';

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const short = (n: number) => formatCount(Math.floor(n));
const nameOf = (p: GamePlayer | null | undefined) =>
  !p ? '' : personHandle(p, personName(p));

const UPGRADE_ICONS: Record<StreamWichUpgradeKind, string> = { mic: 'Mic', light: 'Lightbulb', cam: 'Camera', crew: 'Users', studio: 'Clapperboard' };
const UPGRADE_ORDER: StreamWichUpgradeKind[] = ['mic', 'light', 'cam', 'crew', 'studio'];
const SKIN_COSTS: Record<StreamWichSkin, number> = { classic: 0, paper: 2_500, neon: 6_000, synthwave: 12_000 };
const UPGRADE_BASE: Record<StreamWichUpgradeKind, { cost: number; boost: number }> = {
  mic: { cost: 400, boost: 0.1 }, light: { cost: 3_000, boost: 0.25 }, cam: { cost: 20_000, boost: 0.5 }, crew: { cost: 120_000, boost: 1 }, studio: { cost: 800_000, boost: 2.5 },
};

/** "7h 12m" or "12m". */
function hoursMinutes(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? spanText({ hour: h, minute: m }) : spanText({ minute: Math.max(1, m) });
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

const edgeWidth = (skin: SwSkin) => (skin.id === 'paper' ? 1.5 : 1);
const glowOf = (skin: SwSkin) =>
  skin.glow ? { shadowColor: skin.accent, shadowOpacity: 0.75, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 5 } : null;

function Panel({ skin, title, icon, children }: { skin: SwSkin; title: string; icon?: string; children: React.ReactNode }) {
  return (
    <View style={[styles.panel, { borderColor: skin.edge, borderWidth: edgeWidth(skin) }]}>
      <Fill colors={skin.panel} style={StyleSheet.absoluteFill} />
      <View style={styles.panelTitleRow}>
        {icon ? <Icon name={icon as never} size={15} color={skin.accent} /> : null}
        <Text style={[styles.panelTitle, { color: skin.accent }]}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

/** The skin's button; the fill sits on an inner View so press styling cannot repaint it. */
function SkinButton({ skin, label, onPress, disabled, busy, icon, small }: {
  skin: SwSkin; label: string; onPress: () => void; disabled?: boolean; busy?: boolean; icon?: string; small?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ opacity: disabled ? 0.45 : pressed ? 0.85 : 1 })}>
      <View style={[small ? styles.smallButton : styles.button, { backgroundColor: skin.buttonBg }, !disabled && glowOf(skin)]}>
        {busy ? <ActivityIndicator size="small" color={skin.buttonInk} /> : icon ? <Icon name={icon as never} size={small ? 13 : 15} color={skin.buttonInk} /> : null}
        <Text style={[small ? styles.smallButtonLabel : styles.buttonLabel, { color: skin.buttonInk }]} numberOfLines={1}>{label}</Text>
      </View>
    </Pressable>
  );
}

function StreamWichGame({ wallet, data, retry }: { wallet: string | null; data: StreamWichState | undefined; retry?: () => unknown }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const signedIn = !!wallet;
  const [me, setMe] = useState<StreamWichMe | null>(data?.me ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    if (data?.me) setMe(data.me);
  }, [data?.me]);

  const skin = skinOf(me?.skin ?? 'classic');
  const live = me?.live ?? null;
  const now = useNow(!!live?.earning);

  const { data: myPet, isLoading: petLoading, isLoadingError: petFailed, refetch: retryPet } = useQuery({
    queryKey: ['my-stream-pet'],
    queryFn: getMyPet,
    enabled: signedIn,
    staleTime: 60_000,
  });

  const signIn = () => navigation.navigate(ScreenNames.SignIn);
  const goLive = () => navigation.navigate(ScreenNames.LiveStudio);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['streamwich'] });
  const run = async (key: string, task: () => Promise<{ me: StreamWichMe }>, done?: string) => {
    if (!signedIn) return signIn();
    setBusy(key);
    try {
      const res = await task();
      setMe(res.me);
      if (done) toastSuccess(done);
      refresh();
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const transferNotifications = useMutation({
    mutationFn: streamWichSetTransferNotifications,
    onSuccess: ({ enabled }) => {
      queryClient.setQueryData<StreamWichState>(['streamwich', wallet], (cur) => (cur ? { ...cur, transferNotificationsEnabled: enabled } : cur));
    },
    onError: (e) => toastError(errorText(e)),
  });

  // This minute so far: what the next payout brings if it keeps earning.
  const minuteSoFar = useMemo(() => {
    if (!live?.earning || !me) return 0;
    const next = Date.parse(live.nextPayAt);
    const into = Math.max(0, Math.min(60, 60 - (next - now) / 1000));
    return Math.floor(into * me.perSecond);
  }, [live, me, now]);
  const nextIn = live ? Math.max(0, Math.ceil((Date.parse(live.nextPayAt) - now) / 1000)) : 0;

  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const send = async () => {
    const n = Math.floor(Number(amount));
    if (!to.trim() || !Number.isFinite(n) || n < 1) {
      toastError(t('games.streamwich.sendMissing'));
      return;
    }
    await run('send', async () => {
      const res = await streamWichSend({ to: to.trim(), amount: n, note: note.trim() || undefined });
      setAmount('');
      setNote('');
      toastSuccess(t('games.streamwich.sent', { coins: short(n), name: nameOf(res.transfer.other) }));
      return res;
    });
  };

  const upgrades = me?.upgrades ?? UPGRADE_ORDER.map((kind) => ({ kind, level: 0, boost: UPGRADE_BASE[kind].boost, cost: UPGRADE_BASE[kind].cost as number | null, maxed: false }));
  const skins = me?.skins ?? SKIN_ORDER.map((id) => ({ id, cost: SKIN_COSTS[id], owned: id === 'classic' }));
  const transfers = data?.transfers ?? [];
  const board = data?.leaderboard ?? [];
  const pet = myPet?.pet ?? null;
  const inputStyle = [styles.input, { color: skin.ink, backgroundColor: skin.field, borderColor: skin.edge }];

  let status: string;
  if (!signedIn) status = t('games.streamwich.statusSignedOut');
  else if (!live) status = t('games.streamwich.statusOffline', { n: short(me?.perMinute ?? 60) });
  else if (live.reason === 'paused') status = t('games.streamwich.statusPaused');
  else if (live.reason === 'no-viewers') status = t('games.streamwich.statusWaiting');
  else status = t('games.streamwich.statusEarning', { n: short(minuteSoFar), s: nextIn });

  return (
    <View>
      <View style={[styles.hero, { borderColor: skin.edge, borderWidth: edgeWidth(skin) }]}>
        <Fill colors={skin.bg} style={StyleSheet.absoluteFill} />
        <Text style={[styles.balanceLabel, { color: skin.accent }]}>{t('games.streamwich.balanceLabel')}</Text>
        <Text style={[styles.balance, { color: skin.ink }, skin.glow && { textShadowColor: skin.accent, textShadowRadius: 12, textShadowOffset: { width: 0, height: 0 } }]} accessibilityLiveRegion="polite" adjustsFontSizeToFit numberOfLines={1}>
          {short(me?.balance ?? 0)}
        </Text>
        <Text style={[styles.small, { color: skin.dim }]}>
          {t('games.streamwich.rate', { n: short(me?.perMinute ?? 60), m: (me?.multiplier ?? 1).toFixed(2).replace(/\.?0+$/, '') })}
        </Text>

        <View style={styles.art}>
          <SandwichArt skin={skin} size={180} live={!!live?.earning} />
          {live?.earning && minuteSoFar > 0 ? (
            <View style={[styles.minutePop, { backgroundColor: skin.buttonBg }]}>
              <Text style={[styles.minutePopText, { color: skin.buttonInk }]}>+{short(minuteSoFar)}</Text>
            </View>
          ) : null}
        </View>

        <View style={[styles.status, { backgroundColor: skin.field, borderColor: skin.edge }]}>
          <View style={[styles.dot, { backgroundColor: live?.earning ? LIVE_DOT : skin.faint }]} />
          <Text style={[styles.statusText, { color: skin.ink }]}>{status}</Text>
        </View>
        {live ? (
          <Text style={[styles.small, { color: skin.dim, marginTop: 8 }]}>
            {t('games.streamwich.thisStream', { coins: short(live.coins), viewers: short(live.viewers) })}
          </Text>
        ) : (
          <View style={{ marginTop: 12 }}>
            {signedIn
              ? <SkinButton skin={skin} label={t('games.streamwich.goLive')} icon="Radio" onPress={goLive} />
              : <SkinButton skin={skin} label={t('games.signIn')} onPress={signIn} />}
          </View>
        )}
        {signedIn && (me?.graceSecondsLeft ?? 0) > 0 ? (
          <Text style={[styles.small, { color: skin.dim, marginTop: 8, paddingHorizontal: 16, textAlign: 'center' }]}>
            {t('games.streamwich.grace', { time: hoursMinutes(me!.graceSecondsLeft) })}
          </Text>
        ) : null}
      </View>

      <Panel skin={skin} title={t('games.streamwich.boostsTitle')} icon="Zap">
        <View style={{ gap: 8 }}>
          {upgrades.map((u) => {
            const affordable = !!me && u.cost !== null && me.balance >= u.cost;
            const disabled = u.maxed || (signedIn && !affordable);
            const name = t(`games.streamwich.upgrade.${u.kind}`);
            return (
              <View key={u.kind} style={[styles.row, { backgroundColor: skin.field, borderColor: skin.edge }]}>
                <View style={[styles.rowIcon, { borderColor: skin.edge }]}>
                  <Icon name={UPGRADE_ICONS[u.kind] as never} size={18} color={skin.accent} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.rowName, { color: skin.ink }]} numberOfLines={1}>
                    {name}
                    <Text style={[styles.rowLevel, { color: skin.faint }]}>{'  '}{t('games.streamwich.level', { level: u.level })}</Text>
                  </Text>
                  <Text style={[styles.small, { color: skin.dim }]}>{t('games.streamwich.boostEach', { n: Math.round(u.boost * 100) })}</Text>
                </View>
                <SkinButton
                  small
                  skin={skin}
                  label={u.maxed ? t('games.streamwich.maxed') : short(u.cost ?? 0)}
                  disabled={disabled}
                  busy={busy === u.kind}
                  onPress={() => void run(u.kind, () => streamWichUpgrade(u.kind), t('games.streamwich.bought', { name }))}
                />
              </View>
            );
          })}
        </View>
        <Text style={[styles.note, { color: skin.faint }]}>{t('games.streamwich.onlyStreaming')}</Text>
      </Panel>

      <Panel skin={skin} title={t('games.streamwich.skinsTitle')} icon="Palette">
        <View style={styles.skinGrid}>
          {skins.map((s) => {
            const look = SW_SKINS[s.id];
            const wearing = (me?.skin ?? 'classic') === s.id;
            const tooDear = signedIn && !s.owned && (me?.balance ?? 0) < s.cost;
            const label = t(`games.streamwich.skin.${s.id}`);
            return (
              <Pressable
                key={s.id}
                accessibilityRole="button"
                accessibilityState={{ selected: wearing, disabled: wearing || tooDear }}
                accessibilityLabel={label}
                disabled={busy === `skin-${s.id}` || wearing || tooDear}
                onPress={() => void run(`skin-${s.id}`, () => streamWichSkin(s.id), s.owned ? undefined : t('games.streamwich.skinBought', { name: label }))}
                style={styles.skinCell}
              >
                <View style={[styles.skinTile, { borderColor: wearing ? skin.accent : look.edge, borderWidth: wearing ? 2 : 1, opacity: !wearing && tooDear ? 0.6 : 1 }]}>
                  <Fill colors={look.bg} style={StyleSheet.absoluteFill} />
                  <SandwichArt skin={look} size={64} />
                  <Text style={[styles.skinName, { color: look.ink }]}>{label}</Text>
                  {busy === `skin-${s.id}` ? (
                    <ActivityIndicator size="small" color={look.accent} />
                  ) : (
                    <Text style={[styles.skinCost, { color: look.dim }]}>
                      {wearing ? t('games.streamwich.wearing') : s.owned ? t('games.streamwich.wear') : t('games.streamwich.cost', { n: short(s.cost) })}
                    </Text>
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
      </Panel>

      <Panel skin={skin} title={t('games.streamwich.petTitle')} icon="Cookie">
        {pet ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <PetSprite look={pet.look} color={pet.color} stage={pet.stage} mood={pet.mood} size={72} alive />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.rowName, { color: skin.ink }]} numberOfLines={1}>{pet.name}</Text>
              <Text style={[styles.small, { color: skin.dim }]}>
                {t('games.streamwich.petToday', { done: short(me?.pet.today ?? 0), cap: short(me?.pet.perDay ?? 10) })}
              </Text>
            </View>
            <SkinButton
              small
              skin={skin}
              label={t('games.streamwich.petButton', { n: short(me?.pet.cost ?? 300) })}
              disabled={me ? me.balance < me.pet.cost || me.pet.today >= me.pet.perDay : false}
              busy={busy === 'pet'}
              onPress={() => void run('pet', async () => {
                const res = await streamWichFeedPet();
                void queryClient.invalidateQueries({ queryKey: ['my-stream-pet'] });
                return res;
              }, t('games.streamwich.petFed', { pet: pet.name }))}
            />
          </View>
        ) : petLoading ? (
          <PageContentSkeleton section round count={1} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
        ) : petFailed ? (
          <LoadErrorState compact onRetry={retryPet} />
        ) : (
          <View style={{ gap: 10 }}>
            <Text style={[styles.body, { color: skin.dim }]}>{t('games.streamwich.petNone')}</Text>
            {signedIn ? <SkinButton skin={skin} label={t('games.streamwich.petHatch')} onPress={goLive} /> : null}
          </View>
        )}
      </Panel>

      <Panel skin={skin} title={t('games.streamwich.sendTitle')} icon="Send">
        <View style={{ gap: 8 }}>
          <TextInput value={to} onChangeText={setTo} placeholder={t('games.streamwich.toPlaceholder')} placeholderTextColor={skin.faint} selectionColor={skin.accent} cursorColor={skin.accent} autoCapitalize="none" autoCorrect={false} style={inputStyle} />
          <TextInput value={amount} onChangeText={(v) => setAmount(v.replace(/[^\d]/g, ''))} placeholder={t('games.streamwich.amountPlaceholder')} placeholderTextColor={skin.faint} selectionColor={skin.accent} cursorColor={skin.accent} keyboardType="number-pad" style={inputStyle} />
          <TextInput value={note} onChangeText={(v) => setNote(v.slice(0, NOTE_MAX))} placeholder={t('games.streamwich.notePlaceholder')} placeholderTextColor={skin.faint} selectionColor={skin.accent} cursorColor={skin.accent} maxLength={NOTE_MAX} style={inputStyle} />
          <SkinButton skin={skin} label={t('games.streamwich.sendButton')} icon="Send" busy={busy === 'send'} onPress={() => void send()} />
        </View>
        {signedIn && typeof data?.transferNotificationsEnabled === 'boolean' ? (
          <SwitchLine style={styles.switchRow}>
            <Text style={[styles.body, { flex: 1, color: skin.dim }]}>{t('games.streamwich.transferNotifications')}</Text>
            <CustomSwitch
              accessibilityLabel={t('games.streamwich.transferNotifications')}
              value={data.transferNotificationsEnabled}
              onValueChange={(enabled) => transferNotifications.mutate(enabled)}
              disabled={transferNotifications.isPending}
              busy={transferNotifications.isPending}
            />
          </SwitchLine>
        ) : null}
        {transfers.length ? (
          <View style={{ gap: 6, marginTop: 10 }}>
            {transfers.slice(0, 6).map((tr) => (
              <View key={tr.id} style={styles.transfer}>
                <Icon name={tr.direction === 'in' ? 'ArrowDownLeft' : 'ArrowUpRight'} size={14} color={tr.direction === 'in' ? skin.accent2 : skin.accent} />
                <Text style={[styles.transferText, { color: skin.dim }]} numberOfLines={1}>
                  {tr.direction === 'in' ? t('games.streamwich.fromLine', { name: nameOf(tr.other) }) : t('games.streamwich.toLine', { name: nameOf(tr.other) })}
                  {tr.note ? <Text style={{ color: skin.faint }}>{` · ${tr.note}`}</Text> : null}
                </Text>
                <Text style={[styles.transferAmount, { color: tr.direction === 'in' ? skin.accent2 : skin.ink }]}>
                  {tr.direction === 'in' ? '+' : '−'}{short(tr.amount)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </Panel>

      <Panel skin={skin} title={t('games.streamwich.boardTitle')} icon="Trophy">
        {!data ? (
          retry ? <LoadErrorState compact onRetry={retry} /> : <PageContentSkeleton section round count={3} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
        ) : board.length ? (
          <View style={{ gap: 6 }}>
            {board.map((row) => (
              <View key={row.player.address} style={[styles.boardRow, row.player.address === wallet && { backgroundColor: skin.field, borderWidth: 1, borderColor: skin.accent }]}>
                <Text style={[styles.rank, { color: skin.faint }]}>{row.rank}</Text>
                <PersonAvatar person={row.player} uri={row.player.avatarImageUrl} size={28} name={nameOf(row.player).replace('@', '')} />
                <Text style={[styles.boardName, { color: skin.ink }]} numberOfLines={1}>{nameOf(row.player)}</Text>
                <Text style={[styles.boardCoins, { color: skin.accent }]}>{short(row.totalEarned)}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={[styles.note, { color: skin.faint, marginTop: 0 }]}>{t('games.streamwich.boardEmpty')}</Text>
        )}
      </Panel>

      <View style={[styles.disclaimer, { borderColor: skin.edge }]}>
        <Fill colors={skin.panel} style={StyleSheet.absoluteFill} />
        <Text style={[styles.disclaimerText, { color: skin.dim }]}>{t('games.streamwich.disclaimer')}</Text>
      </View>
    </View>
  );
}

const StreamWichScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const wallet = (user?.walletAddress || user?.address)?.toLowerCase() ?? null;
  const { data, isLoading, isLoadingError, refetch } = useQuery({
    queryKey: ['streamwich', wallet],
    queryFn: () => streamWichState(!!wallet),
    staleTime: 15_000,
    refetchInterval: pollLoaded(20_000),
  });
  const [shareOpen, setShareOpen] = useState(false);

  return (
    <View className="bg-theme-background" style={{ flex: 1 }}>
      <ScreenHeader
        title={t('games.streamwich.title')}
        icon="arcade"
        rightContent={(
          <Pressable accessibilityRole="button" accessibilityLabel={t('games.share')} hitSlop={8} onPress={() => setShareOpen(true)}>
            <Icon name="Share2" size={18} color={SOFT} />
          </Pressable>
        )}
      />
      <ScrollView contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }} keyboardShouldPersistTaps="handled">
        {isLoading && wallet ? (
          <PageContentSkeleton style={{ marginTop: 40 }} />
        ) : (
          <StreamWichGame key={wallet ?? 'guest'} wallet={wallet} data={data} retry={isLoadingError ? refetch : undefined} />
        )}
      </ScrollView>
      <ArcadeShareSheet open={shareOpen} onClose={() => setShareOpen(false)} slug="streamwich" title={t('games.streamwich.title')} />
    </View>
  );
};

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingTop: 18, paddingBottom: 18, marginHorizontal: 8, marginBottom: 10, borderRadius: 16, overflow: 'hidden' },
  balanceLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 2.2, textTransform: 'uppercase' },
  balance: { fontSize: 40, fontWeight: '800', marginTop: 2, paddingHorizontal: 16, fontVariant: ['tabular-nums'] },
  small: { fontSize: 12, lineHeight: 17 },
  body: { fontSize: 14, lineHeight: 20 },
  art: { marginTop: 12, alignItems: 'center', justifyContent: 'center' },
  minutePop: { position: 'absolute', right: -6, top: 0, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  minutePopText: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  status: { marginTop: 12, marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 7, maxWidth: '92%' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { flexShrink: 1, fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  panel: { marginHorizontal: 8, marginBottom: 10, padding: 16, borderRadius: 16, overflow: 'hidden' },
  panelTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  panelTitle: { fontSize: 13, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 9, borderWidth: 1 },
  rowIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  rowName: { fontSize: 14, fontWeight: '600' },
  rowLevel: { fontSize: 12, fontWeight: '400' },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  buttonLabel: { fontSize: 14, fontWeight: '800' },
  smallButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  smallButtonLabel: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  note: { fontSize: 12, lineHeight: 17, marginTop: 10 },
  skinGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  skinCell: { width: '50%', padding: 4 },
  skinTile: { alignItems: 'center', gap: 4, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 6, overflow: 'hidden' },
  skinName: { fontSize: 12, fontWeight: '800' },
  skinCost: { fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  input: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, borderWidth: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  transfer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  transferText: { flex: 1, minWidth: 0, fontSize: 12 },
  transferAmount: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6 },
  rank: { width: 20, textAlign: 'center', fontSize: 12, fontWeight: '700' },
  boardName: { flex: 1, minWidth: 0, fontSize: 14 },
  boardCoins: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  disclaimer: { marginHorizontal: 8, marginTop: 4, borderRadius: 12, padding: 12, borderWidth: 1, overflow: 'hidden' },
  disclaimerText: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
});

export default StreamWichScreen;
