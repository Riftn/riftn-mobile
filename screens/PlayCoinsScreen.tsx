/**
 * PlayCoinsScreen
 * ===============
 * Native twin of riftn-web /app/playcoins (Discover > PlayCoins, and the
 * Arcade's "Make a PlayCoin" card): a wallet for play coins, kept apart from
 * the real wallet.
 *
 *  - Your play coins: SillyCoin, StreamWich and every PlayCoin you hold.
 *  - Make your PlayCoin: a name, a symbol and a generated coin picture
 *    (shuffle until you like it, or "Draw it for me": four pictures drawn
 *    from the name and an optional style line, tap one). One per person. It then plays like
 *    SillyCoin on PlayCoinScreen.
 *  - Most held: every PlayCoin, the ones the most people hold first.
 *
 * Game points only, never real tokens (riftn-backend src/games/playcoin.service.ts).
 * Page text uses hex ink so the System Light tone pass flips it with the theme.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import Icon from '../components/ui/Icon';
import ScreenHeader from '../components/ScreenHeader';
import { KitButton, PageEmpty, PageSection } from '../components/page/PageKit';
import { ScreenNames } from '../navigation/ScreenNames';
import { useUser } from '../context/AuthContext';
import { toastError, toastSuccess } from '../libs/toast';
import { formatCount } from '../libs/format-count';
import { WEBSITE_LINK } from '../config/links';
import {
  playCoinArtUrl, playCoinCreate, playCoinDraw, playCoinSetLook, playCoinsOverview, randomPlayCoinSeed,
  type GamePlayer, type PlayCoin, type PlayCoinsOverview,
} from '../services/games.service';
import PageContentSkeleton from '../components/common/PageContentSkeleton';
import { personName, personHandle } from "../libs/person-name";

const INK = '#FFFFFF';
const MUTED = '#A1A1AA';
const FIELD_BG = 'hsla(0, 0%, 100%, 0.06)';
const FIELD_EDGE = 'hsla(0, 0%, 100%, 0.12)';

const num = (n: number) => formatCount(Math.floor(n));
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const nameOf = (p: GamePlayer | null | undefined) =>
  !p ? '' : personHandle(p, personName(p));

/** SillyCoin and StreamWich: round cuts of their Arcade art (served by the website). */
const GAME_ART: Record<string, { art: string; screen: ScreenNames }> = {
  sillycoin: { art: `${WEBSITE_LINK}/playcoins/sillycoin.webp`, screen: ScreenNames.SillyCoin },
  streamwich: { art: `${WEBSITE_LINK}/playcoins/streamwich.webp`, screen: ScreenNames.StreamWich },
};

function CoinRow({ art, title, sub, value, valueSub, onPress }: { art: string; title: string; sub?: string; value?: string; valueSub?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <View style={styles.row}>
        <Image source={{ uri: art }} style={styles.rowArt} contentFit="cover" accessibilityIgnoresInvertColors />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
          {sub ? <Text style={styles.rowSub} numberOfLines={1}>{sub}</Text> : null}
        </View>
        {value !== undefined ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.rowValue}>{value}</Text>
            {valueSub ? <Text style={styles.rowSub}>{valueSub}</Text> : null}
          </View>
        ) : null}
        <Icon name="ChevronRight" size={16} color={MUTED} />
      </View>
    </Pressable>
  );
}

/**
 * "Draw it for me": a style line and a Draw button, then four pictures drawn
 * from the coin's name. Tapping one hands it to `onPick`.
 */
function DrawPictures({ name, picked, onPick, disabled }: { name: string; picked: string | null; onPick: (url: string) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState('');
  const [drawing, setDrawing] = useState(false);
  const [pictures, setPictures] = useState<string[]>([]);
  const ready = name.trim().length >= 2;

  const draw = async () => {
    if (drawing || !ready) return;
    setDrawing(true);
    try {
      const res = await playCoinDraw(name.trim(), style.trim());
      setPictures(res.pictures);
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setDrawing(false);
    }
  };

  if (!open) {
    return (
      <View style={{ alignItems: 'flex-start' }}>
        <KitButton variant="quiet" label={t('games.playcoins.drawOpen')} disabled={disabled} icon={<Icon name="WandSparkles" size={14} color={INK} />} onPress={() => setOpen(true)} />
      </View>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.note}>
        {ready ? t('games.playcoins.drawHint', { name: name.trim() }) : t('games.playcoins.drawNeedName')}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput
          value={style}
          onChangeText={(v) => setStyle(v.slice(0, 80))}
          placeholder={t('games.playcoins.drawStyle')}
          placeholderTextColor={MUTED}
          maxLength={80}
          returnKeyType="go"
          onSubmitEditing={() => void draw()}
          style={[styles.input, { flex: 1 }]}
          accessibilityLabel={t('games.playcoins.drawStyle')}
        />
        <KitButton
          label={pictures.length ? t('games.playcoins.drawAgain') : t('games.playcoins.drawButton')}
          disabled={drawing || !ready || disabled}
          icon={drawing ? <ActivityIndicator size="small" color="#0B0B0C" /> : null}
          onPress={() => void draw()}
        />
      </View>
      {drawing || pictures.length ? (
        <View style={styles.drawGrid}>
          {(drawing ? ['', '', '', ''] : pictures).map((pic, i) =>
            !pic ? (
              <View key={`seat-${i}`} style={[styles.drawCell, styles.drawSeat]} />
            ) : (
              <Pressable
                key={pic}
                disabled={disabled}
                onPress={() => onPick(pic)}
                accessibilityRole="button"
                accessibilityState={{ selected: picked === pic }}
                accessibilityLabel={t('games.playcoins.drawPick', { n: i + 1 })}
                style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.85 : 1 })}
              >
                <View style={styles.drawCell}>
                  <Image source={{ uri: pic }} style={[styles.drawImage, picked && picked !== pic ? { opacity: 0.6 } : null]} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
                  {picked === pic ? (
                    <View style={styles.drawCheck}><Icon name="Check" size={13} color="#0B0B0C" /></View>
                  ) : null}
                </View>
              </Pressable>
            ),
          )}
        </View>
      ) : null}
    </View>
  );
}

function MakeCoin({ onMade }: { onMade: (coin: PlayCoin) => void }) {
  const { t } = useTranslation();
  const [seed, setSeed] = useState(randomPlayCoinSeed);
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [picture, setPicture] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const make = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { coin } = await playCoinCreate({ name: name.trim(), symbol: symbol.trim(), seed, ...(picture ? { picture } : {}) });
      toastSuccess(t('games.playcoins.made', { name: coin.name }));
      onMade(coin);
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <View style={{ alignItems: 'center', gap: 8 }}>
        {picture ? (
          <View style={[styles.makeArt, { alignItems: 'center', justifyContent: 'center' }]}>
            <Image source={{ uri: picture }} style={styles.makeDrawn} contentFit="cover" transition={150} accessibilityLabel={t('games.playcoins.pictureAlt')} />
          </View>
        ) : (
          <Image source={{ uri: playCoinArtUrl(seed) }} style={styles.makeArt} contentFit="contain" transition={150} accessibilityLabel={t('games.playcoins.pictureAlt')} />
        )}
        <KitButton variant="quiet" label={t('games.playcoins.shuffle')} icon={<Icon name="Shuffle" size={14} color={INK} />} onPress={() => { setPicture(null); setSeed(randomPlayCoinSeed()); }} />
      </View>
      <Text style={styles.label}>{t('games.playcoins.nameLabel')}</Text>
      <TextInput
        value={name}
        onChangeText={(v) => setName(v.slice(0, 24))}
        placeholder={t('games.playcoins.namePlaceholder')}
        placeholderTextColor={MUTED}
        maxLength={24}
        style={styles.input}
        accessibilityLabel={t('games.playcoins.nameLabel')}
      />
      <Text style={styles.label}>{t('games.playcoins.symbolLabel')}</Text>
      <TextInput
        value={symbol}
        onChangeText={(v) => setSymbol(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
        placeholder={t('games.playcoins.symbolPlaceholder')}
        placeholderTextColor={MUTED}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={6}
        style={styles.input}
        accessibilityLabel={t('games.playcoins.symbolLabel')}
      />
      <DrawPictures name={name} picked={picture} onPick={setPicture} disabled={busy} />
      <Text style={styles.note}>{t('games.playcoins.makeRules')}</Text>
      <KitButton
        label={t('games.playcoins.makeButton')}
        disabled={busy || name.trim().length < 2 || symbol.length < 2}
        icon={busy ? <ActivityIndicator size="small" color="#0B0B0C" /> : null}
        onPress={() => void make()}
      />
    </View>
  );
}

function OwnCoin({ coin, onChanged }: { coin: PlayCoin; onChanged: (coin: PlayCoin) => void }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const [busy, setBusy] = useState(false);
  const shuffle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await playCoinSetLook(coin.symbol, { seed: randomPlayCoinSeed() });
      onChanged(res.coin);
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const applyPicture = async (picture: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await playCoinSetLook(coin.symbol, { picture });
      onChanged(res.coin);
      toastSuccess(t('games.playcoins.drawSaved'));
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 14 }}>
    <View style={styles.own}>
      <Image source={{ uri: playCoinArtUrl(coin.art) }} style={styles.ownArt} contentFit="contain" transition={150} accessibilityIgnoresInvertColors />
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Text style={styles.ownName} numberOfLines={1}>{coin.name} <Text style={styles.rowSub}>{coin.symbol}</Text></Text>
        <Text style={styles.rowSub}>{t('games.playcoins.holders', { count: coin.holders, formattedCount: num(coin.holders) })}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
          <KitButton label={t('games.playcoins.play')} onPress={() => navigation.navigate(ScreenNames.PlayCoin, { symbol: coin.symbol })} />
          <KitButton
            variant="quiet"
            label={t('games.playcoins.shuffle')}
            disabled={busy}
            icon={busy ? <ActivityIndicator size="small" color={INK} /> : <Icon name="Shuffle" size={14} color={INK} />}
            onPress={() => void shuffle()}
          />
        </View>
      </View>
    </View>
    <DrawPictures name={coin.name} picked={null} onPick={(pic) => void applyPicture(pic)} disabled={busy} />
    </View>
  );
}

const PlayCoinsScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const user = useUser();
  const wallet = (user?.walletAddress || user?.address)?.toLowerCase() ?? null;
  const queryKey = ['playcoins', wallet];
  const { data, isLoading, error, refetch } = useQuery({
    queryKey,
    queryFn: () => playCoinsOverview(!!wallet),
    staleTime: 15_000,
  });

  // Tick the wallet rows forward with the auto-miners between refreshes.
  const [now, setNow] = useState(() => Date.now());
  const [loadedAt, setLoadedAt] = useState(() => Date.now());
  useEffect(() => { setLoadedAt(Date.now()); }, [data]);
  const ticking = !!data?.wallet && [...data.wallet.games, ...data.wallet.playcoins].some((c) => c.perSecond > 0);
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  const grown = (balance: number, perSecond: number) => balance + (perSecond * Math.max(0, now - loadedAt)) / 1000;
  const perSecondLine = (n: number) => (n > 0 ? t('games.playcoins.perSecond', { n: num(n) }) : undefined);

  const setMine = (coin: PlayCoin) => {
    queryClient.setQueryData<PlayCoinsOverview>(queryKey, (current) => (current ? { ...current, mine: coin } : current));
    void queryClient.invalidateQueries({ queryKey: ['playcoins'] });
  };
  const open = (symbol: string) => navigation.navigate(ScreenNames.PlayCoin, { symbol });

  return (
    <View className="bg-theme-background" style={{ flex: 1 }}>
      <ScreenHeader title={t('games.playcoins.title')} icon="wallet" />
      <ScrollView contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
        <Text style={styles.subtitle}>{t('games.playcoins.subtitle')}</Text>
        {isLoading ? (
          <PageContentSkeleton style={{ marginTop: 40 }} />
        ) : error && !data ? (
          <PageEmpty icon="wallet" title={errorText(error)} action={<KitButton label={t('common.retry', 'Retry')} onPress={() => void refetch()} />} />
        ) : (
          <>
            {!wallet ? (
              <PageSection>
                <PageEmpty
                  icon="wallet"
                  title={t('games.playcoins.signedOutTitle')}
                  body={t('games.playcoins.signedOutBody')}
                  action={<KitButton label={t('games.signIn')} onPress={() => navigation.navigate(ScreenNames.SignIn)} />}
                />
              </PageSection>
            ) : null}

            {data?.wallet ? (
              <PageSection title={t('games.playcoins.walletTitle')}>
                {data.wallet.games.map((g) => (
                  <CoinRow
                    key={g.kind}
                    art={GAME_ART[g.kind]?.art ?? playCoinArtUrl(1)}
                    title={g.name}
                    sub={g.kind === 'sillycoin' ? t('games.playcoins.sillySub') : t('games.playcoins.wichSub')}
                    value={num(grown(g.balance, g.perSecond))}
                    valueSub={perSecondLine(g.perSecond)}
                    onPress={() => GAME_ART[g.kind] && navigation.navigate(GAME_ART[g.kind].screen)}
                  />
                ))}
                {data.wallet.playcoins.map((c) => (
                  <CoinRow
                    key={c.symbol}
                    art={playCoinArtUrl(c.art)}
                    title={`${c.name} (${c.symbol})`}
                    sub={c.mine ? t('games.playcoins.yourCoin') : undefined}
                    value={num(grown(c.balance, c.perSecond))}
                    valueSub={perSecondLine(c.perSecond)}
                    onPress={() => open(c.symbol)}
                  />
                ))}
              </PageSection>
            ) : null}

            {wallet ? (
              <PageSection title={data?.mine ? t('games.playcoins.yourCoinTitle') : t('games.playcoins.makeTitle')}>
                {data?.mine ? <OwnCoin coin={data.mine} onChanged={setMine} /> : <MakeCoin onMade={(coin) => { setMine(coin); open(coin.symbol); }} />}
              </PageSection>
            ) : null}

            <PageSection title={t('games.playcoins.boardTitle')}>
              {data?.leaderboard.length ? (
                data.leaderboard.map((c) => (
                  <CoinRow
                    key={c.symbol}
                    art={playCoinArtUrl(c.art)}
                    title={`${c.rank ?? ''}. ${c.name} (${c.symbol})`}
                    sub={t('games.playcoins.madeBy', { name: nameOf(c.creator) })}
                    value={num(c.holders)}
                    valueSub={t('games.playcoins.holdersShort')}
                    onPress={() => open(c.symbol)}
                  />
                ))
              ) : (
                <Text style={styles.note}>{t('games.playcoins.boardEmpty')}</Text>
              )}
            </PageSection>
          </>
        )}
        <Text style={styles.disclaimer}>{t('games.playcoins.disclaimer')}</Text>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  subtitle: { color: MUTED, fontSize: 12, lineHeight: 18, paddingHorizontal: 16, paddingBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  rowArt: { width: 40, height: 40, borderRadius: 20 },
  rowTitle: { color: INK, fontSize: 14, fontWeight: '600' },
  rowSub: { color: MUTED, fontSize: 12, fontWeight: '400' },
  rowValue: { color: INK, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  makeArt: { width: 128, height: 128 },
  makeDrawn: { width: 104, height: 104, borderRadius: 52 },
  drawGrid: { flexDirection: 'row', gap: 8 },
  drawCell: { flex: 1, aspectRatio: 1 },
  drawSeat: { borderRadius: 999, backgroundColor: FIELD_BG },
  drawImage: { width: '100%', height: '100%', borderRadius: 999 },
  drawCheck: { position: 'absolute', right: 0, bottom: 0, width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  label: { color: MUTED, fontSize: 12, fontWeight: '600' },
  input: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: INK, backgroundColor: FIELD_BG, borderWidth: 1, borderColor: FIELD_EDGE },
  note: { color: MUTED, fontSize: 12, lineHeight: 17 },
  own: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  ownArt: { width: 88, height: 88 },
  ownName: { color: INK, fontSize: 16, fontWeight: '700' },
  disclaimer: { color: MUTED, fontSize: 12, lineHeight: 18, textAlign: 'center', paddingHorizontal: 20, paddingTop: 12 },
});

export default PlayCoinsScreen;
