/**
 * PlayCoinScreen
 * ==============
 * Native twin of riftn-web /arcade/playcoins/:symbol: one PlayCoin, played
 * like SillyCoin. Tap the coin to mine, buy upgrades, send coins to friends,
 * see who holds the most.
 *
 * PlayCoins are just for fun and have no value: not a token, never connected
 * to a wallet. The server keeps every count (riftn-backend
 * src/games/playcoin.service.ts) with SillyCoin's rules: at most 15 taps a
 * second count and auto-miners pay for at most 8 hours away.
 *
 * The cabinet is lit in the coin's own colours (from its generated picture).
 * All colours are hsla so the System Light tone pass leaves them alone.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type GestureResponderEvent } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { LinearGradient as Fill } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Haptics } from '../libs/haptics';
import Icon from '../components/ui/Icon';
import PersonAvatar from '../components/common/PersonAvatar';
import ScreenHeader from '../components/ScreenHeader';
import { ScreenNames } from '../navigation/ScreenNames';
import { useUser } from '../context/AuthContext';
import { useUserProfileSheet } from '../context/UserProfileSheetContext';
import { toastError, toastSuccess } from '../libs/toast';
import ArcadeShareSheet from '../components/games/ArcadeShareSheet';
import { formatCount } from '../libs/format-count';
import { playCoinPalette } from '../libs/playcoinColors';
import {
  SILLY_UPGRADES, playCoinArtUrl, playCoinMine, playCoinSend, playCoinState, playCoinUpgrade,
  type GamePlayer, type PlayCoinState, type SillyMe, type SillyUpgrade, type SillyUpgradeKind,
} from '../services/games.service';
import PageContentSkeleton from '../components/common/PageContentSkeleton';
import { personName, personHandle } from "../libs/person-name";

const MAX_TAPS_PER_SECOND = 15;
const SYNC_MS = 3000;
const NOTE_MAX = 80;
const COIN = 188;

const WHITE = 'hsla(0, 0%, 100%, 1)';
const LILAC = 'hsla(0, 0%, 100%, 0.82)';
const FAINT = 'hsla(0, 0%, 100%, 0.6)';
const IN_GREEN = 'hsla(152, 70%, 62%, 1)';
/** Text outside the game card follows the theme (the tone pass flips this grey). */
const SOFT = 'hsla(240, 5%, 65%, 1)';

type Palette = ReturnType<typeof playCoinPalette>;
type Num = (n: number) => string;
const num: Num = (n) => formatCount(Math.floor(n));
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const nameOf = (p: GamePlayer | null | undefined) =>
  !p ? '' : personHandle(p, personName(p));
const UPGRADE_ICONS: Record<SillyUpgradeKind, string> = {
  pick: 'Hammer', miner: 'Bot', rig: 'Zap', gpu: 'Cpu', excavator: 'Truck', farm: 'Server', quantum: 'Atom',
  lava: 'Flame', moon: 'Moon', asteroid: 'Orbit', dyson: 'Sun', portal: 'Disc3', timeloop: 'Hourglass', multiverse: 'Infinity',
};

function Panel({ title, icon, pal, children }: { title?: string; icon?: string; pal: Palette; children: React.ReactNode }) {
  return (
    <View style={[styles.panel, { borderColor: pal.edge }]}>
      <Fill colors={pal.panel} style={StyleSheet.absoluteFill} />
      {title ? (
        <View style={styles.panelTitleRow}>
          {icon ? <Icon name={icon as never} size={15} color={pal.glow} /> : null}
          <Text style={[styles.panelTitle, { color: pal.glow }]}>{title}</Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** The coin-coloured button; the fill sits on an inner View so press styling cannot repaint it. */
function CoinButton({ label, onPress, disabled, icon, small, pal }: { label: string; onPress: () => void; disabled?: boolean; icon?: React.ReactNode; small?: boolean; pal: Palette }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ opacity: disabled ? 0.4 : pressed ? 0.85 : 1 })}>
      <View style={[small ? styles.buyButton : styles.bigButton, { backgroundColor: pal.button }]}>
        {icon}
        <Text style={[small ? styles.buyLabel : styles.bigLabel, { color: pal.buttonInk }]} numberOfLines={1}>{label}</Text>
      </View>
    </Pressable>
  );
}

interface Floater { id: number; x: number; y: number; n: number }

function FloatingGain({ f, onDone, color }: { f: Floater; onDone: (id: number) => void; color: string }) {
  const lift = useSharedValue(0);
  useEffect(() => {
    lift.value = withTiming(1, { duration: 800, easing: Easing.out(Easing.quad) }, (finished) => {
      if (finished) runOnJS(onDone)(f.id);
    });
  }, [f.id, lift, onDone]);
  const style = useAnimatedStyle(() => ({
    opacity: lift.value < 0.15 ? lift.value / 0.15 : 1 - (lift.value - 0.15) / 0.85,
    transform: [{ translateY: -70 * lift.value }, { scale: 0.85 + 0.3 * lift.value }],
  }));
  return (
    <Animated.Text pointerEvents="none" style={[styles.floater, { left: f.x - 60, top: f.y - 16, color, textShadowColor: color }, style]}>
      +{num(f.n)}
    </Animated.Text>
  );
}

function UpgradeRow({ u, affordable, busy, signedIn, onBuy, pal }: { u: SillyUpgrade; affordable: boolean; busy: boolean; signedIn: boolean; onBuy: () => void; pal: Palette }) {
  const { t } = useTranslation();
  const disabled = u.maxed || busy || (signedIn && !affordable);
  return (
    <View style={[styles.upgradeRow, { backgroundColor: pal.well }]}>
      <View style={[styles.upgradeIcon, { borderColor: pal.glowSoft, backgroundColor: pal.glowFaint }]}>
        <Icon name={UPGRADE_ICONS[u.kind] as never} size={18} color={pal.glow} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.upgradeName} numberOfLines={1}>
          {t(`games.sillycoin.upgrade.${u.kind}`)}
          <Text style={styles.upgradeLevel}>{'  '}{t('games.sillycoin.level', { level: u.level })}</Text>
        </Text>
        <Text style={styles.upgradeEffect} numberOfLines={2}>
          {u.perTap
            ? t('games.sillycoin.effectTap', { n: num(u.perTap) })
            : t('games.sillycoin.effectSecond', { n: num(u.perSecond) })}
        </Text>
      </View>
      <View style={{ maxWidth: '48%' }}>
        <CoinButton
          small
          pal={pal}
          label={u.maxed ? t('games.sillycoin.maxed') : num(u.cost ?? 0)}
          onPress={onBuy}
          disabled={disabled}
          icon={busy ? <ActivityIndicator size="small" color={pal.buttonInk} /> : null}
        />
      </View>
    </View>
  );
}

function PlayCoinGame({ wallet, data, pal }: { wallet: string | null; data: PlayCoinState; pal: Palette }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const { showUserProfile } = useUserProfileSheet();
  const signedIn = !!wallet;
  const { coin } = data;
  const symbol = coin.symbol;

  const [base, setBase] = useState<{ me: SillyMe; at: number } | null>(null);
  const pending = useRef(0);
  const inflight = useRef(0);
  const [pendingShown, setPendingShown] = useState(0);
  const tapTimes = useRef<number[]>([]);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const floaterId = useRef(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [demoCoins, setDemoCoins] = useState(0);
  const awayShown = useRef(false);
  const [now, setNow] = useState(() => Date.now());
  const scale = useSharedValue(1);
  const coinStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  useEffect(() => {
    if (!data.me) return;
    setBase({ me: data.me, at: Date.now() });
    if (!awayShown.current && data.me.awayEarned > 0) {
      awayShown.current = true;
      const hours = Math.max(1, Math.round(data.me.awaySeconds / 3600));
      toastSuccess(t('games.playcoins.awayToast', { coins: num(data.me.awayEarned), symbol, hours }));
    }
  }, [data.me, symbol, t]);

  const me = base?.me ?? null;
  useEffect(() => {
    if (!me || me.perSecond <= 0) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [me]);
  const live = me
    ? me.balance + (me.perSecond * Math.max(0, now - (base?.at ?? now))) / 1000 + pendingShown * me.perTap
    : demoCoins;

  const apply = useCallback((next: SillyMe) => setBase({ me: next, at: Date.now() }), []);
  const takeTaps = useCallback(() => {
    const taps = pending.current;
    pending.current = 0;
    inflight.current = taps;
    return taps;
  }, []);
  const doneTaps = useCallback((taps: number, ok: boolean) => {
    inflight.current = 0;
    if (!ok) pending.current += taps;
    setPendingShown(pending.current);
  }, []);

  const flush = useCallback(async () => {
    if (!signedIn || pending.current <= 0 || inflight.current > 0) return;
    const taps = takeTaps();
    try {
      const res = await playCoinMine(symbol, taps);
      apply(res.me);
      doneTaps(taps, true);
    } catch {
      doneTaps(taps, false);
    }
  }, [signedIn, symbol, apply, takeTaps, doneTaps]);

  useEffect(() => {
    if (!signedIn) return;
    const timer = setInterval(() => void flush(), SYNC_MS);
    const sub = AppState.addEventListener('change', (state) => { if (state !== 'active') void flush(); });
    return () => {
      clearInterval(timer);
      sub.remove();
      void flush();
    };
  }, [signedIn, flush]);

  const removeFloater = useCallback((id: number) => setFloaters((list) => list.filter((f) => f.id !== id)), []);

  const tap = (event: GestureResponderEvent) => {
    const at = Date.now();
    tapTimes.current = tapTimes.current.filter((x) => at - x < 1000);
    const counted = tapTimes.current.length < MAX_TAPS_PER_SECOND;
    scale.value = withSequence(withTiming(0.9, { duration: 60 }), withSpring(1, { damping: 8, stiffness: 400 }));
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    if (!counted) return;
    tapTimes.current.push(at);
    if (signedIn) {
      pending.current += 1;
      setPendingShown(pending.current + inflight.current);
    } else {
      setDemoCoins((c) => c + 1);
    }
    const id = ++floaterId.current;
    const { locationX, locationY } = event.nativeEvent;
    setFloaters((list) => [...list.slice(-12), { id, x: locationX || COIN / 2, y: locationY || COIN / 3, n: me?.perTap ?? 1 }]);
  };

  const signIn = () => navigation.navigate(ScreenNames.SignIn);

  const buy = async (kind: SillyUpgradeKind) => {
    if (!signedIn) return signIn();
    if (inflight.current > 0) return;
    setBusy(kind);
    const taps = takeTaps();
    try {
      const res = await playCoinUpgrade(symbol, kind, taps);
      apply(res.me);
      doneTaps(taps, true);
      toastSuccess(t(`games.sillycoin.bought.${kind}`));
    } catch (e) {
      doneTaps(taps, false);
      toastError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const send = async () => {
    if (!signedIn) return signIn();
    const n = Math.floor(Number(amount));
    if (!to.trim() || !Number.isFinite(n) || n < 1) {
      toastError(t('games.sillycoin.sendMissing'));
      return;
    }
    if (inflight.current > 0) return;
    setBusy('send');
    const taps = takeTaps();
    try {
      const res = await playCoinSend(symbol, { to: to.trim(), amount: n, note: note.trim() || undefined, taps });
      apply(res.me);
      doneTaps(taps, true);
      toastSuccess(t('games.playcoins.sent', { coins: num(n), symbol, name: nameOf(res.transfer.other) }));
      setAmount('');
      setNote('');
      void queryClient.invalidateQueries({ queryKey: ['playcoin', symbol] });
      void queryClient.invalidateQueries({ queryKey: ['playcoins'] });
    } catch (e) {
      doneTaps(taps, false);
      toastError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const upgrades: SillyUpgrade[] = (me?.allUpgrades ?? me?.upgrades ?? (Object.keys(SILLY_UPGRADES) as SillyUpgradeKind[]).map((kind) => ({
    kind, level: 0, cost: SILLY_UPGRADES[kind].base, maxed: false, perTap: SILLY_UPGRADES[kind].perTap, perSecond: SILLY_UPGRADES[kind].perSecond,
  }))).filter((u) => u.kind in UPGRADE_ICONS);
  const transfers = data.transfers ?? [];
  const board = data.leaderboard ?? [];
  const input = [styles.input, { backgroundColor: pal.well, borderColor: pal.edge }];

  return (
    <View>
      <View style={[styles.hero, { borderColor: pal.edge }]}>
        <Fill colors={pal.dusk} style={StyleSheet.absoluteFill} />
        <Text style={[styles.balanceLabel, { color: pal.glow }]}>{t('games.playcoins.balanceLabel', { symbol })}</Text>
        <Text style={[styles.balance, { textShadowColor: pal.glow }]} accessibilityLiveRegion="polite" adjustsFontSizeToFit numberOfLines={1}>{num(live)}</Text>
        <Text style={styles.rates}>
          {t('games.sillycoin.rates', { tap: num(me?.perTap ?? 1), second: num(me?.perSecond ?? 0) })}
        </Text>
        <View style={styles.stage}>
          <View style={[styles.halo, { backgroundColor: pal.glowFaint }]} pointerEvents="none" />
          <Pressable
            onPressIn={tap}
            accessibilityRole="button"
            accessibilityLabel={t('games.sillycoin.tapLabel')}
            style={[styles.coinWrap, { shadowColor: pal.glow }]}
          >
            <Animated.View style={coinStyle}>
              <Image source={{ uri: playCoinArtUrl(coin.art) }} style={styles.coinImage} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
            </Animated.View>
            <View pointerEvents="none" style={styles.pick}>
              <Icon name="Hammer" size={38} color={pal.glow} />
            </View>
            {floaters.map((f) => <FloatingGain key={f.id} f={f} onDone={removeFloater} color={pal.glow} />)}
          </Pressable>
        </View>
        <View style={styles.hintPill}><Text style={styles.hint}>{t('games.sillycoin.tapHint')}</Text></View>
        <Pressable
          accessibilityRole="link"
          onPress={() => showUserProfile(coin.creator.address || coin.creator.username || '')}
          hitSlop={6}
        >
          <Text style={styles.madeBy}>{t('games.playcoins.madeBy', { name: nameOf(coin.creator) })}</Text>
        </Pressable>
        {!signedIn ? (
          <View style={[styles.signInBox, { borderColor: pal.edge, backgroundColor: pal.well }]}>
            <Text style={styles.signInText}>{t('games.playcoins.signInPrompt', { symbol })}</Text>
            <CoinButton pal={pal} label={t('games.signIn')} onPress={signIn} />
          </View>
        ) : null}
      </View>

      <Panel pal={pal} title={t('games.sillycoin.upgradesTitle')} icon="Hammer">
        <View style={{ gap: 8 }}>
          {upgrades.map((u) => (
            <UpgradeRow
              key={u.kind}
              u={u}
              pal={pal}
              signedIn={signedIn}
              busy={busy === u.kind}
              affordable={!!me && u.cost !== null && live >= u.cost}
              onBuy={() => void buy(u.kind)}
            />
          ))}
        </View>
        <Text style={styles.note}>{t('games.sillycoin.idleNote')}</Text>
      </Panel>

      <Panel pal={pal} title={t('games.playcoins.sendTitle', { symbol })} icon="Send">
        <View style={{ gap: 8 }}>
          <TextInput
            value={to}
            onChangeText={setTo}
            placeholder={t('games.sillycoin.toPlaceholder')}
            placeholderTextColor={FAINT}
            selectionColor={pal.glow}
            cursorColor={pal.glow}
            autoCapitalize="none"
            autoCorrect={false}
            style={input}
          />
          <TextInput
            value={amount}
            onChangeText={(v) => setAmount(v.replace(/[^\d]/g, ''))}
            placeholder={t('games.sillycoin.amountPlaceholder')}
            placeholderTextColor={FAINT}
            selectionColor={pal.glow}
            cursorColor={pal.glow}
            keyboardType="number-pad"
            style={input}
          />
          <TextInput
            value={note}
            onChangeText={(v) => setNote(v.slice(0, NOTE_MAX))}
            placeholder={t('games.sillycoin.notePlaceholder')}
            placeholderTextColor={FAINT}
            selectionColor={pal.glow}
            cursorColor={pal.glow}
            maxLength={NOTE_MAX}
            style={input}
          />
          <CoinButton
            pal={pal}
            label={t('games.sillycoin.sendButton')}
            disabled={busy === 'send'}
            onPress={() => void send()}
            icon={busy === 'send' ? <ActivityIndicator size="small" color={pal.buttonInk} /> : <Icon name="Send" size={14} color={pal.buttonInk} />}
          />
        </View>
        <Text style={styles.note}>{t('games.playcoins.sendNote')}</Text>
        {transfers.length ? (
          <View style={{ gap: 6, marginTop: 10 }}>
            {transfers.slice(0, 6).map((tr) => (
              <View key={tr.id} style={styles.transfer}>
                <Icon name={tr.direction === 'in' ? 'ArrowDownLeft' : 'ArrowUpRight'} size={14} color={tr.direction === 'in' ? IN_GREEN : pal.glow} />
                <Text style={styles.transferText} numberOfLines={1}>
                  {tr.direction === 'in'
                    ? t('games.sillycoin.fromLine', { name: nameOf(tr.other) })
                    : t('games.sillycoin.toLine', { name: nameOf(tr.other) })}
                  {tr.note ? <Text style={{ color: FAINT }}>{` · ${tr.note}`}</Text> : null}
                </Text>
                <Text style={[styles.transferAmount, { color: tr.direction === 'in' ? IN_GREEN : LILAC }]}>
                  {tr.direction === 'in' ? '+' : '−'}{num(tr.amount)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </Panel>

      <Panel pal={pal} title={t('games.playcoins.holdersTitle')} icon="Trophy">
        {board.length ? (
          <View style={{ gap: 6 }}>
            {board.map((row) => (
              <View key={row.player.address} style={[styles.boardRow, row.player.address === wallet && { backgroundColor: pal.glowFaint, borderWidth: 1, borderColor: pal.glowSoft }]}>
                <Text style={styles.rank}>{row.rank}</Text>
                <PersonAvatar person={row.player} uri={row.player.avatarImageUrl} size={28} name={nameOf(row.player).replace('@', '')} />
                <Text style={styles.boardName} numberOfLines={1}>{nameOf(row.player)}</Text>
                <Text style={[styles.boardCoins, { color: pal.glow }]}>{num(row.balance)}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.note}>{t('games.playcoins.holdersEmpty')}</Text>
        )}
      </Panel>
    </View>
  );
}

const PlayCoinScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const symbol = String(route.params?.symbol ?? '').toUpperCase();
  const user = useUser();
  const wallet = (user?.walletAddress || user?.address)?.toLowerCase() ?? null;
  const { data, isLoading, error } = useQuery({
    queryKey: ['playcoin', symbol, wallet],
    queryFn: () => playCoinState(symbol, !!wallet),
    enabled: !!symbol,
    staleTime: 15_000,
  });
  const [shareOpen, setShareOpen] = useState(false);
  const pal = useMemo(() => playCoinPalette(data?.coin.accent), [data?.coin.accent]);
  const title = data ? `${data.coin.name} (${data.coin.symbol})` : symbol || t('games.playcoins.title');

  return (
    <View className="bg-theme-background" style={{ flex: 1 }}>
      <ScreenHeader
        title={title}
        icon="arcade"
        rightContent={(
          <Pressable accessibilityRole="button" accessibilityLabel={t('games.share')} hitSlop={8} onPress={() => setShareOpen(true)}>
            <Icon name="Share2" size={18} color={SOFT} />
          </Pressable>
        )}
      />
      <ScrollView contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
        {isLoading ? (
          <PageContentSkeleton style={{ marginTop: 40 }} />
        ) : data ? (
          <PlayCoinGame key={`${symbol}:${wallet ?? 'guest'}`} wallet={wallet} data={data} pal={pal} />
        ) : (
          <View style={styles.missing}>
            <Text style={styles.missingText}>{error ? errorText(error) : t('games.playcoins.notFound', { symbol })}</Text>
          </View>
        )}
        <Pressable accessibilityRole="link" onPress={() => navigation.navigate(ScreenNames.PlayCoins)} hitSlop={6}>
          <Text style={styles.seeAll}>{t('games.playcoins.seeAll')}</Text>
        </Pressable>
        <View style={styles.disclaimer}>
          <Text style={styles.disclaimerText}>{t('games.playcoins.disclaimer')}</Text>
        </View>
      </ScrollView>
      <ArcadeShareSheet open={shareOpen} onClose={() => setShareOpen(false)} slug={`playcoins/${symbol}`} title={title} />
    </View>
  );
};

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingTop: 18, paddingBottom: 16, marginHorizontal: 8, marginBottom: 10, borderRadius: 16, overflow: 'hidden', borderWidth: 1 },
  balanceLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 2.2, textTransform: 'uppercase' },
  balance: { color: WHITE, fontSize: 40, fontWeight: '800', marginTop: 2, paddingHorizontal: 16, fontVariant: ['tabular-nums'], textShadowRadius: 14, textShadowOffset: { width: 0, height: 0 } },
  rates: { color: LILAC, fontSize: 12, marginTop: 2, paddingHorizontal: 16, textAlign: 'center' },
  stage: { alignSelf: 'stretch', height: COIN + 56, marginTop: 8, alignItems: 'center', justifyContent: 'center' },
  halo: { position: 'absolute', width: COIN + 70, height: COIN + 70, borderRadius: (COIN + 70) / 2 },
  coinWrap: { width: COIN, height: COIN, borderRadius: COIN / 2, shadowOpacity: 0.6, shadowRadius: 22, shadowOffset: { width: 0, height: 0 } },
  coinImage: { width: COIN, height: COIN, borderRadius: COIN / 2 },
  pick: { position: 'absolute', right: -8, top: -8, transform: [{ rotate: '12deg' }] },
  floater: { position: 'absolute', width: 120, textAlign: 'center', fontSize: 18, fontWeight: '800', textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 } },
  hintPill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: 'hsla(0, 0%, 0%, 0.45)' },
  hint: { color: LILAC, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  madeBy: { color: FAINT, fontSize: 12, marginTop: 10 },
  signInBox: { marginTop: 14, marginHorizontal: 16, alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1 },
  signInText: { color: LILAC, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  panel: { marginHorizontal: 8, marginBottom: 10, padding: 16, borderRadius: 16, overflow: 'hidden', borderWidth: 1 },
  panelTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  panelTitle: { fontSize: 13, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' },
  upgradeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 9 },
  upgradeIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  upgradeName: { color: WHITE, fontSize: 14, fontWeight: '600' },
  upgradeLevel: { color: FAINT, fontSize: 12, fontWeight: '400' },
  upgradeEffect: { color: LILAC, fontSize: 12, marginTop: 1 },
  bigButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  bigLabel: { fontSize: 14, fontWeight: '800' },
  buyButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  buyLabel: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'], flexShrink: 1 },
  note: { color: FAINT, fontSize: 12, lineHeight: 17, marginTop: 10 },
  input: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: WHITE, borderWidth: 1 },
  transfer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  transferText: { flex: 1, minWidth: 0, color: LILAC, fontSize: 12 },
  transferAmount: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6 },
  rank: { width: 20, textAlign: 'center', color: FAINT, fontSize: 12, fontWeight: '700' },
  boardName: { flex: 1, minWidth: 0, color: WHITE, fontSize: 14 },
  boardCoins: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  missing: { margin: 16, padding: 16, alignItems: 'center' },
  missingText: { color: SOFT, fontSize: 14, textAlign: 'center' },
  seeAll: { color: SOFT, fontSize: 13, fontWeight: '600', textAlign: 'center', textDecorationLine: 'underline', marginVertical: 10 },
  disclaimer: { marginHorizontal: 8, marginTop: 4, borderRadius: 12, padding: 12, backgroundColor: 'hsla(266, 80%, 12%, 1)', borderWidth: 1, borderColor: 'hsla(280, 100%, 50%, 0.4)' },
  disclaimerText: { color: 'hsla(277, 100%, 89%, 1)', fontSize: 12, lineHeight: 18, textAlign: 'center' },
});

export default PlayCoinScreen;
