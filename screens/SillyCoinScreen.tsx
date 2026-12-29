/**
 * SillyCoinScreen
 * ===============
 * Native twin of riftn-web /arcade/sillycoin: a tap-to-mine idle game. Tap
 * the coin, buy a bigger pick and auto-miners, send coins to friends, climb
 * the top 10.
 *
 * SillyCoins are just for fun and have no value: not a token, never connected
 * to a wallet. The server keeps the count (riftn-backend
 * src/games/sillycoin.service.ts). Taps are batched and synced every few
 * seconds; the server accepts at most 15 a second and pays auto-miners for at
 * most 8 hours away, so this screen counts the same way.
 *
 * Signed out, the coin still taps (nothing is saved) and the screen asks to
 * sign in to keep the coins and send them.
 *
 * Look: Synthwave (picked by the request poster): purple dusk, a striped sun
 * setting behind a chrome coin, a neon grid, neon pink buttons. The game
 * keeps that look in every theme, like a cabinet in an arcade.
 *
 * Numbers read short (1.2M) by default; the 1.2M / 1,200,000 switch under the
 * balance shows every number in full instead, remembered on this device.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import LoadErrorState from '../components/ui/LoadErrorState';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type GestureResponderEvent } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Line, LinearGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { LinearGradient as Fill } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Haptics } from '../libs/haptics';
import Icon from '../components/ui/Icon';
import CustomSwitch from '../components/ui/CustomSwitch';
import SwitchLine from '../components/ui/SwitchLine';
import PersonAvatar from '../components/common/PersonAvatar';
import ScreenHeader from '../components/ScreenHeader';
import { ScreenNames } from '../navigation/ScreenNames';
import { useAuth } from '../context/AuthContext';
import { toastError, toastSuccess } from '../libs/toast';
import ArcadeShareSheet from '../components/games/ArcadeShareSheet';
import { formatCount } from '../libs/format-count';
import {
  SILLY_UPGRADES, sillyMine, sillySend, sillySetTransferNotifications, sillyState, sillyUpgrade,
  type GamePlayer, type SillyMe, type SillyState, type SillyUpgrade, type SillyUpgradeKind,
} from '../services/games.service';
import PageContentSkeleton from '../components/common/PageContentSkeleton';
import { personName, personHandle } from "../libs/person-name";
import { ScenePane } from '../components/page/PageKit';
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

const MAX_TAPS_PER_SECOND = 15;
const SYNC_MS = 3000;
const NOTE_MAX = 80;
const COIN = 176;
const STAGE = 320;
const HORIZON = 246;
const SUN = 280;
const NUMBERS_KEY = 'riftn:sillycoin:numbers';

// Synthwave palette (hsla so the System Light tone pass leaves it alone).
const WHITE = 'hsla(0, 0%, 100%, 1)';
const PINK = 'hsla(311, 100%, 58%, 1)';
const PINK_INK = 'hsla(283, 100%, 8%, 1)';
const CYAN = 'hsla(188, 100%, 59%, 1)';
const SUNNY = 'hsla(46, 100%, 62%, 1)';
const LILAC = 'hsla(277, 100%, 89%, 1)';
const DIM = 'hsla(268, 43%, 72%, 1)';
const FAINT = 'hsla(266, 30%, 58%, 1)';
/** Text outside the game card follows the theme (the tone pass flips this grey). */
const SOFT = '#A1A1AA';
const MUTED = FAINT;
const INK = PINK_INK;
const PANEL = ['hsla(264, 69%, 19%, 0.97)', 'hsla(263, 84%, 10%, 0.97)'] as const;
const DUSK = ['hsla(263, 94%, 7%, 1)', 'hsla(265, 72%, 14%, 1)', 'hsla(273, 76%, 21%, 1)'] as const;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const short = (n: number) => formatCount(Math.floor(n));
/** 1,200,000: the full number, for players who switch it on. */
const full = (n: number) => Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); // exact-number
type Num = (n: number) => string;
const nameOf = (p: GamePlayer | null | undefined) =>
  !p ? '' : personHandle(p, personName(p));
const UPGRADE_ICONS: Record<SillyUpgradeKind, string> = {
  pick: 'Hammer', miner: 'Bot', rig: 'Zap', gpu: 'Cpu', excavator: 'Truck', farm: 'Server', quantum: 'Atom',
  lava: 'Flame', moon: 'Moon', asteroid: 'Orbit', dyson: 'Sun', portal: 'Disc3', timeloop: 'Hourglass', multiverse: 'Infinity',
};

/** Short (1.2M) or full (1,200,000) numbers, remembered on this device. */
function useNumberStyle() {
  const [fullNumbers, setFullNumbers] = useState(false);
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(NUMBERS_KEY).then((v) => { if (alive && v === 'full') setFullNumbers(true); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  const choose = useCallback((next: boolean) => {
    setFullNumbers(next);
    void AsyncStorage.setItem(NUMBERS_KEY, next ? 'full' : 'short').catch(() => undefined);
  }, []);
  return [fullNumbers, choose] as const;
}

/** A Synthwave card: deep purple with a neon edge. */
function SynthPanel({ title, icon, children }: { title?: string; icon?: string; children: React.ReactNode }) {
  return (
    <View style={styles.panel}>
      <Fill colors={PANEL} style={StyleSheet.absoluteFill} />
      {title ? (
        <View style={styles.panelTitleRow}>
          {icon ? <Icon name={icon as never} size={15} color={CYAN} /> : null}
          <Text style={styles.panelTitle}>{title}</Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Neon pink button; the fill sits on an inner View so press styling cannot repaint it. */
function NeonButton({ label, onPress, disabled, icon, small }: { label: string; onPress: () => void; disabled?: boolean; icon?: React.ReactNode; small?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ opacity: disabled ? 0.4 : pressed ? 0.85 : 1 })}>
      <View style={[small ? styles.buyButton : styles.neonButton, !disabled && styles.neonGlow]}>
        {icon}
        <Text style={small ? styles.buyLabel : styles.neonLabel} numberOfLines={1}>{label}</Text>
      </View>
    </Pressable>
  );
}

/** The sunset behind the coin: a striped sun sinking into a neon grid. */
function SynthStage({ width }: { width: number }) {
  const cx = width / 2;
  const sunTop = 8;
  const gridLines = useMemo(() => {
    const rows = Array.from({ length: 7 }, (_, i) => HORIZON + (STAGE - HORIZON) * Math.pow((i + 1) / 7, 1.8));
    const cols = Array.from({ length: 25 }, (_, i) => i - 12);
    return { rows, cols };
  }, []);
  // Gaps in the lower half of the sun, wider as it sinks.
  const gaps = [[0.54, 0.03], [0.64, 0.04], [0.74, 0.06], [0.85, 0.07]];
  return (
    <Svg width={width} height={STAGE} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFD23F" />
          <Stop offset="0.38" stopColor="#FF8A3D" />
          <Stop offset="0.72" stopColor="#FF2BD6" />
          <Stop offset="1" stopColor="#9D00FF" />
        </LinearGradient>
        <LinearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#2B0A4F" />
          <Stop offset="1" stopColor="#12002B" />
        </LinearGradient>
        <ClipPath id="sunCut">
          <Rect x={cx - SUN / 2} y={sunTop} width={SUN} height={SUN * gaps[0][0]} />
          {gaps.map(([at, gap], i) => {
            const start = at + gap;
            const end = i + 1 < gaps.length ? gaps[i + 1][0] : 1;
            return <Rect key={i} x={cx - SUN / 2} y={sunTop + SUN * start} width={SUN} height={SUN * (end - start)} />;
          })}
        </ClipPath>
      </Defs>
      <Circle cx={cx} cy={sunTop + SUN / 2} r={SUN / 2 + 14} fill="#FF2BD6" fillOpacity={0.12} />
      <G clipPath="url(#sunCut)">
        <Circle cx={cx} cy={sunTop + SUN / 2} r={SUN / 2} fill="url(#sun)" />
      </G>
      <Rect x={0} y={HORIZON} width={width} height={STAGE - HORIZON} fill="url(#floor)" />
      {gridLines.cols.map((k) => (
        <Line key={`c${k}`} x1={cx + k * 22} y1={HORIZON} x2={cx + k * 110} y2={STAGE} stroke="#FF2BD6" strokeOpacity={0.7} strokeWidth={1.5} />
      ))}
      {gridLines.rows.map((y, i) => (
        <Line key={`r${i}`} x1={0} y1={y} x2={width} y2={y} stroke="#FF2BD6" strokeOpacity={0.35 + 0.08 * i} strokeWidth={1.5} />
      ))}
      <Rect x={0} y={HORIZON - 1} width={width} height={3} fill="#FF2BD6" />
      <Rect x={0} y={HORIZON - 4} width={width} height={9} fill="#FF2BD6" fillOpacity={0.25} />
    </Svg>
  );
}


function CoinArt() {
  return (
    <Svg width={COIN} height={COIN} viewBox="0 0 200 200">
      <Defs>
        <LinearGradient id="chrome" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.38" stopColor="#C9D3F0" />
          <Stop offset="0.49" stopColor="#5B3F8C" />
          <Stop offset="0.53" stopColor="#F5D0FE" />
          <Stop offset="0.78" stopColor="#A5B4FC" />
          <Stop offset="1" stopColor="#E0E7FF" />
        </LinearGradient>
        <LinearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#2DE2FF" />
          <Stop offset="0.5" stopColor="#8B5CF6" />
          <Stop offset="1" stopColor="#FF2BD6" />
        </LinearGradient>
        <LinearGradient id="letter" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.48" stopColor="#E9D5FF" />
          <Stop offset="0.52" stopColor="#7C3AED" />
          <Stop offset="1" stopColor="#F0ABFC" />
        </LinearGradient>
      </Defs>
      <Circle cx="100" cy="100" r="99" fill="#FF2BD6" fillOpacity={0.25} />
      <Circle cx="100" cy="100" r="95" fill="url(#rim)" />
      <Circle cx="100" cy="100" r="85" fill="url(#chrome)" />
      <Circle cx="100" cy="100" r="69" fill="none" stroke="#FF2BD6" strokeOpacity={0.8} strokeWidth={3} />
      <SvgText x="104" y="136" textAnchor="middle" fontSize="96" fontWeight="900" fill="#2DE2FF" fillOpacity={0.75}>S</SvgText>
      <SvgText x="99" y="132" textAnchor="middle" fontSize="96" fontWeight="900" fill="url(#letter)" stroke="#FF2BD6" strokeWidth={2.5}>S</SvgText>
      <Ellipse cx="70" cy="50" rx="28" ry="10" fill="hsla(0, 0%, 100%, 1)" fillOpacity={0.55} transform="rotate(-28 70 50)" />
    </Svg>
  );
}

interface Floater { id: number; x: number; y: number; n: number }

function FloatingGain({ f, onDone, num }: { f: Floater; onDone: (id: number) => void; num: Num }) {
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
    <Animated.Text pointerEvents="none" style={[styles.floater, { left: f.x - 60, top: f.y - 16 }, style]}>
      +{num(f.n)}
    </Animated.Text>
  );
}

function UpgradeRow({ u, affordable, busy, signedIn, onBuy, num }: { u: SillyUpgrade; affordable: boolean; busy: boolean; signedIn: boolean; onBuy: () => void; num: Num }) {
  const { t } = useTranslation();
  const disabled = u.maxed || busy || (signedIn && !affordable);
  return (
    <View style={styles.upgradeRow}>
      <View style={styles.upgradeIcon}><Icon name={UPGRADE_ICONS[u.kind] as never} size={18} color={CYAN} /></View>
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
        <NeonButton
          small
          label={u.maxed ? t('games.sillycoin.maxed') : num(u.cost ?? 0)}
          onPress={onBuy}
          disabled={disabled}
          icon={busy ? <ActivityIndicator size="small" color={INK} /> : null}
        />
      </View>
    </View>
  );
}

function SillyGame({ wallet, data, retry }: { wallet: string | null; data: SillyState | undefined; retry?: () => unknown }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const signedIn = !!wallet;
  const transferNotifications = useMutation({
    mutationFn: sillySetTransferNotifications,
    onSuccess: async ({ enabled }) => {
      const queryKey = ['sillycoin', wallet];
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData<SillyState>(queryKey, (current) =>
        current ? { ...current, transferNotificationsEnabled: enabled } : current,
      );
    },
    onError: (error) => toastError(errorText(error)),
  });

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
  const [fullNumbers, setFullNumbers] = useNumberStyle();
  const num: Num = fullNumbers ? full : short;
  const numRef = useRef(num);
  numRef.current = num;
  const [stageWidth, setStageWidth] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const scale = useSharedValue(1);
  const coinStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  useEffect(() => {
    if (!data?.me) return;
    setBase({ me: data.me, at: Date.now() });
    if (!awayShown.current && data.me.awayEarned > 0) {
      awayShown.current = true;
      const hours = Math.max(1, Math.round(data.me.awaySeconds / 3600));
      toastSuccess(t('games.sillycoin.awayToast', { coins: numRef.current(data.me.awayEarned), hours }));
    }
  }, [data?.me, t]);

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
      const res = await sillyMine(taps);
      apply(res.me);
      doneTaps(taps, true);
    } catch {
      doneTaps(taps, false);
    }
  }, [signedIn, apply, takeTaps, doneTaps]);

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
      const res = await sillyUpgrade(kind, taps);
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
      const res = await sillySend({ to: to.trim(), amount: n, note: note.trim() || undefined, taps });
      apply(res.me);
      doneTaps(taps, true);
      toastSuccess(t('games.sillycoin.sent', { coins: num(n), name: nameOf(res.transfer.other) }));
      setAmount('');
      setNote('');
      void queryClient.invalidateQueries({ queryKey: ['sillycoin'] });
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
  const transfers = data?.transfers ?? [];
  const board = data?.leaderboard ?? [];

  return (
    <View>
      <View style={styles.hero}>
        <Fill colors={DUSK} style={StyleSheet.absoluteFill} />
        <Text style={styles.balanceLabel}>{t('games.sillycoin.balanceLabel')}</Text>
        <Text style={styles.balance} accessibilityLiveRegion="polite" adjustsFontSizeToFit numberOfLines={1}>{num(live)}</Text>
        <Text style={styles.rates}>
          {t('games.sillycoin.rates', { tap: num(me?.perTap ?? 1), second: num(me?.perSecond ?? 0) })}
        </Text>
        <View style={styles.numberSwitch} accessibilityRole="radiogroup" accessibilityLabel={t('games.sillycoin.numberStyle')}>
          {([false, true] as const).map((option) => {
            const on = fullNumbers === option;
            return (
              <Pressable
                key={String(option)}
                onPress={() => setFullNumbers(option)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={option ? t('games.sillycoin.numbersFull') : t('games.sillycoin.numbersShort')}
                hitSlop={4}
              >
                <View style={[styles.numberOption, on && styles.numberOptionOn]}>
                  <Text style={[styles.numberLabel, on && styles.numberLabelOn]}>{option ? '1,200,000' : '1.2M'}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.stage} onLayout={(e) => setStageWidth(e.nativeEvent.layout.width)}>
          {stageWidth > 0 ? <SynthStage width={stageWidth} /> : null}
          <Pressable
            onPressIn={tap}
            accessibilityRole="button"
            accessibilityLabel={t('games.sillycoin.tapLabel')}
            style={styles.coinWrap}
          >
            <Animated.View style={coinStyle}>
              <CoinArt />
            </Animated.View>
            <View pointerEvents="none" style={styles.pick}>
              <Icon name="Hammer" size={38} color={CYAN} />
            </View>
            {floaters.map((f) => <FloatingGain key={f.id} f={f} onDone={removeFloater} num={num} />)}
          </Pressable>
          <View style={styles.hintRow} pointerEvents="none">
            <View style={styles.hintPill}><Text style={styles.hint}>{t('games.sillycoin.tapHint')}</Text></View>
          </View>
        </View>
        {!signedIn ? (
          <View style={styles.signInBox}>
            <Text style={styles.signInText}>{t('games.sillycoin.signInPrompt')}</Text>
            <NeonButton label={t('games.signIn')} onPress={signIn} />
          </View>
        ) : null}
      </View>

      <SynthPanel title={t('games.sillycoin.upgradesTitle')} icon="Hammer">
        <View style={{ gap: 8 }}>
          {upgrades.map((u) => (
            <UpgradeRow
              key={u.kind}
              u={u}
              num={num}
              signedIn={signedIn}
              busy={busy === u.kind}
              affordable={!!me && u.cost !== null && live >= u.cost}
              onBuy={() => void buy(u.kind)}
            />
          ))}
        </View>
        <Text style={styles.note}>{t('games.sillycoin.idleNote')}</Text>
      </SynthPanel>

      <SynthPanel title={t('games.sillycoin.sendTitle')} icon="Send">
        <View style={{ gap: 8 }}>
          <TextInput
            value={to}
            onChangeText={setTo}
            placeholder={t('games.sillycoin.toPlaceholder')}
            placeholderTextColor={MUTED}
            selectionColor={PINK}
            cursorColor={PINK}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />
          <TextInput
            value={amount}
            onChangeText={(v) => setAmount(v.replace(/[^\d]/g, ''))}
            placeholder={t('games.sillycoin.amountPlaceholder')}
            placeholderTextColor={MUTED}
            selectionColor={PINK}
            cursorColor={PINK}
            keyboardType="number-pad"
            style={styles.input}
          />
          <TextInput
            value={note}
            onChangeText={(v) => setNote(v.slice(0, NOTE_MAX))}
            placeholder={t('games.sillycoin.notePlaceholder')}
            placeholderTextColor={MUTED}
            selectionColor={PINK}
            cursorColor={PINK}
            maxLength={NOTE_MAX}
            style={styles.input}
          />
          <NeonButton
            label={t('games.sillycoin.sendButton')}
            disabled={busy === 'send'}
            onPress={() => void send()}
            icon={busy === 'send' ? <ActivityIndicator size="small" color={INK} /> : <Icon name="Send" size={14} color={INK} />}
          />
        </View>
        <Text style={styles.note}>{t('games.sillycoin.sendNote')}</Text>
        {signedIn && typeof data?.transferNotificationsEnabled === 'boolean' ? (
          <SwitchLine style={styles.transferNotifications}>
            <Text style={styles.transferNotificationsLabel}>
              {t('games.sillycoin.transferNotifications')}
            </Text>
            <CustomSwitch
              accessibilityLabel={t('games.sillycoin.transferNotifications')}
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
                <Icon name={tr.direction === 'in' ? 'ArrowDownLeft' : 'ArrowUpRight'} size={14} color={tr.direction === 'in' ? CYAN : PINK} />
                <Text style={styles.transferText} numberOfLines={1}>
                  {tr.direction === 'in'
                    ? t('games.sillycoin.fromLine', { name: nameOf(tr.other) })
                    : t('games.sillycoin.toLine', { name: nameOf(tr.other) })}
                  {tr.note ? <Text style={{ color: MUTED }}>{` · ${tr.note}`}</Text> : null}
                </Text>
                <Text style={[styles.transferAmount, { color: tr.direction === 'in' ? CYAN : LILAC }]}>
                  {tr.direction === 'in' ? '+' : '−'}{num(tr.amount)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </SynthPanel>

      <SynthPanel title={t('games.sillycoin.boardTitle')} icon="Trophy">
        {!data ? (
          retry ? <LoadErrorState compact onRetry={retry} /> : <PageContentSkeleton section round count={3} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
        ) : board.length ? (
          <View style={{ gap: 6 }}>
            {board.map((row) => (
              <View key={row.player.address} style={[styles.boardRow, row.player.address === wallet && styles.boardMine]}>
                <Text style={styles.rank}>{row.rank}</Text>
                <PersonAvatar person={row.player} uri={row.player.avatarImageUrl} size={28} name={nameOf(row.player).replace('@', '')} />
                <Text style={styles.boardName} numberOfLines={1}>{nameOf(row.player)}</Text>
                <Text style={styles.boardCoins}>{num(row.totalMined)}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.note}>{t('games.sillycoin.boardEmpty')}</Text>
        )}
      </SynthPanel>
    </View>
  );
}

const SillyCoinScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const wallet = (user?.walletAddress || user?.address)?.toLowerCase() ?? null;
  const { data, isLoading, isLoadingError, refetch } = useQuery({
    queryKey: ['sillycoin', wallet],
    queryFn: () => sillyState(!!wallet),
    staleTime: 15_000,
  });
  const [shareOpen, setShareOpen] = useState(false);

  return (
    <View className="bg-theme-background" style={{ flex: 1 }}>
      <ScreenHeader
        title={t('games.sillycoin.title')}
        icon="arcade"
        rightContent={(
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('games.share')}
            hitSlop={8}
            onPress={() => setShareOpen(true)}
          >
            <Icon name="Share2" size={18} color={SOFT} />
          </Pressable>
        )}
      />
      <ScrollView contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }} keyboardShouldPersistTaps="handled">
        {isLoading && wallet ? (
          <PageContentSkeleton style={{ marginTop: 40 }} />
        ) : (
          <SillyGame key={wallet ?? 'guest'} wallet={wallet} data={data} retry={isLoadingError ? refetch : undefined} />
        )}
        <ScenePane openStyle={{ paddingTop: 12 }}><Text style={styles.disclaimer}>{t('games.sillycoin.disclaimer')}</Text></ScenePane>
      </ScrollView>
      <ArcadeShareSheet open={shareOpen} onClose={() => setShareOpen(false)} slug="sillycoin" title={t('games.sillycoin.title')} />
    </View>
  );
};

const styles = StyleSheet.create({
  transferNotifications: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 12 },
  transferNotificationsLabel: { flex: 1, color: LILAC, fontSize: 14 },
  hero: { alignItems: 'center', paddingTop: 18, paddingBottom: 16, marginHorizontal: 8, marginBottom: 10, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: 'hsla(311, 100%, 58%, 0.4)' },
  balanceLabel: { color: CYAN, fontSize: 11, fontWeight: '800', letterSpacing: 2.2, textTransform: 'uppercase', textShadowColor: 'hsla(188, 100%, 59%, 0.8)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 } },
  balance: { color: WHITE, fontSize: 40, fontWeight: '800', marginTop: 2, paddingHorizontal: 16, fontVariant: ['tabular-nums'], textShadowColor: 'hsla(311, 100%, 58%, 0.95)', textShadowRadius: 14, textShadowOffset: { width: 0, height: 0 } },
  rates: { color: LILAC, fontSize: 12, marginTop: 2, paddingHorizontal: 16, textAlign: 'center' },
  numberSwitch: { flexDirection: 'row', marginTop: 12, padding: 2, borderRadius: 999, borderWidth: 1, borderColor: 'hsla(311, 100%, 58%, 0.5)', backgroundColor: 'hsla(263, 100%, 5%, 0.6)' },
  numberOption: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 5 },
  numberOptionOn: { backgroundColor: PINK, shadowColor: PINK, shadowOpacity: 0.8, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 4 },
  numberLabel: { color: LILAC, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  numberLabelOn: { color: PINK_INK },
  stage: { alignSelf: 'stretch', height: STAGE, marginTop: 10 },
  coinWrap: { position: 'absolute', top: 60, left: '50%', marginLeft: -COIN / 2, width: COIN, height: COIN, borderRadius: COIN / 2, shadowColor: PINK, shadowOpacity: 0.6, shadowRadius: 22, shadowOffset: { width: 0, height: 0 } },
  pick: { position: 'absolute', right: -8, top: -8, transform: [{ rotate: '12deg' }] },
  floater: { position: 'absolute', width: 120, textAlign: 'center', color: SUNNY, fontSize: 18, fontWeight: '800', textShadowColor: 'hsla(311, 100%, 58%, 0.9)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 } },
  hintRow: { position: 'absolute', left: 12, right: 12, bottom: 6, alignItems: 'center' },
  hintPill: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: 'hsla(266, 100%, 8%, 0.9)', borderWidth: 1, borderColor: 'hsla(311, 100%, 58%, 0.3)' },
  hint: { color: LILAC, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  signInBox: { marginTop: 14, marginHorizontal: 16, alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'hsla(311, 100%, 58%, 0.4)', backgroundColor: 'hsla(263, 100%, 5%, 0.75)' },
  signInText: { color: LILAC, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  panel: { marginHorizontal: 8, marginBottom: 10, padding: 16, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: 'hsla(311, 100%, 58%, 0.3)' },
  panelTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  panelTitle: { color: CYAN, fontSize: 13, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', textShadowColor: 'hsla(188, 100%, 59%, 0.7)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 0 } },
  upgradeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 9, backgroundColor: 'hsla(263, 100%, 5%, 0.45)', borderWidth: 1, borderColor: 'hsla(311, 100%, 58%, 0.15)' },
  upgradeIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'hsla(188, 100%, 59%, 0.1)', borderWidth: 1, borderColor: 'hsla(188, 100%, 59%, 0.4)' },
  upgradeName: { color: WHITE, fontSize: 14, fontWeight: '600' },
  upgradeLevel: { color: FAINT, fontSize: 12, fontWeight: '400' },
  upgradeEffect: { color: DIM, fontSize: 12, marginTop: 1 },
  neonButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: PINK },
  neonLabel: { color: PINK_INK, fontSize: 14, fontWeight: '800' },
  neonGlow: { shadowColor: PINK, shadowOpacity: 0.75, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 5 },
  buyButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: PINK },
  buyLabel: { color: PINK_INK, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'], flexShrink: 1 },
  note: { color: FAINT, fontSize: 12, lineHeight: 17, marginTop: 10 },
  input: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: WHITE, backgroundColor: 'hsla(263, 100%, 5%, 0.55)', borderWidth: 1, borderColor: 'hsla(311, 100%, 58%, 0.3)' },
  transfer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  transferText: { flex: 1, minWidth: 0, color: LILAC, fontSize: 12 },
  transferAmount: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  boardRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6 },
  boardMine: { backgroundColor: 'hsla(311, 100%, 58%, 0.12)', borderWidth: 1, borderColor: 'hsla(311, 100%, 58%, 0.6)' },
  rank: { width: 20, textAlign: 'center', color: FAINT, fontSize: 12, fontWeight: '700' },
  boardName: { flex: 1, minWidth: 0, color: WHITE, fontSize: 14 },
  boardCoins: { color: SUNNY, fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  disclaimer: { color: SOFT, fontSize: 12, lineHeight: 18, textAlign: 'center', paddingHorizontal: 12 },
});

export default SillyCoinScreen;
