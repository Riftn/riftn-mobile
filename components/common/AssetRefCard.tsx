import { tokenLabel } from '../../libs/token-label';
import { IS_APP_STORE_BUILD } from '../../config/storefront';
import SkeletonBlock from '../Feed/SkeletonBlock';
/**
 * Asset Reference Card
 * ====================
 * The card a contract address or a `$TICKER` in user-written text turns into:
 * logo, name, price, the 24h move and a 24h sparkline. Mobile counterpart of
 * web's `AssetRefCards`, sitting next to `DehubLinkCard` in every surface that
 * renders somebody's caption.
 *
 * Same fallback rule as the link cards, and for the same reason: surfaces strip
 * a contract address out of the text once they card it, so a token that cannot
 * resolve — a launch with no pool yet, a chain DexScreener does not index, a
 * rate-limited minute — would silently delete the address from the post. The
 * chip is that fallback and it copies on tap.
 *
 * Tapping a resolved card opens `CashtagSheet`, which is the full breakdown this
 * app already had; the card is the inline summary that was missing.
 */

import { appLocale } from '../../libs/date.util';
import React, { memo, useCallback, useState } from 'react';
import { useTranslation as _useCopy } from 'react-i18next';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useQuery } from '@tanstack/react-query';
import Icon from '../ui/Icon';
import { copyToClipboard } from '../../libs/clipboard.utils';
import CashtagSheet from '../Home/CashtagSheet';
import {
  fetch24hSeries,
  resolveAssetRef,
  type PricePoint,
  type ResolvedAsset,
} from '../../services/asset.service';
import { type AssetRef } from '../../libs/asset-refs';
import { isDhbSymbol } from '../../libs/dhb-symbols';
import { isDhbListingQuery, RIFT_REFERENCE_PRICE } from '../../libs/dhb-listing';

const DEHUB_COIN = require('../../assets/web-icons/dehub-coin.png');

/** Same cap as the link cards: a caption can name a whole portfolio. */
export const MAX_ASSET_CARDS_PER_MESSAGE = 2;

/**
 * Width for a card inside a chat bubble, matching `DehubLinkCard`'s.
 *
 * A bubble sizes itself to its text, so a card with no intrinsic width collapses
 * — and an address-only message is exactly the case where the text is stripped
 * to nothing and there is no width to inherit. Takes the live window width so
 * it follows split-screen and fold changes.
 */
export const bubbleAssetCardWidth = (windowWidth: number): number =>
  Math.min(240, Math.round(windowWidth * 0.75) - 40);

const SPARK_W = 260;
const SPARK_H = 36;

function formatPrice(value: number | null): string {
  if (value == null) return '—';
  if (value >= 1000)
    return `$${value.toLocaleString(appLocale(), { maximumFractionDigits: 0 })}`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value >= 0.01) return `$${value.toFixed(4)}`;
  if (value >= 0.0001) return `$${value.toFixed(6)}`;
  return `$${value.toFixed(8)}`;
}

function formatCompact(value: number | null | undefined): string | null {
  if (!value) return null;
  if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

function shortAddress(address: string): string {
  return address.length > 16
    ? `${address.slice(0, 6)}…${address.slice(-4)}`
    : address;
}

// ── Sparkline ───────────────────────────────────────────────────────────────

const Sparkline: React.FC<{ points: PricePoint[]; positive: boolean }> = ({
  points,
  positive,
}) => {
  const color = positive ? '#F4F4F5' : '#8B8D90';
  const gradientId = positive ? 'asset-spark-up' : 'asset-spark-down';

  // No series to draw — a pinned price, a token with no indexed pool, a
  // rate-limited minute. The card already shows a price and a market cap, so
  // hiding the chart made it look half-loaded; a flat line says the same thing
  // the numbers do.
  const flat = points.length < 2;
  const coords = flat
    ? [
        { x: 0, y: SPARK_H / 2 },
        { x: SPARK_W, y: SPARK_H / 2 },
      ]
    : (() => {
        const prices = points.map((p) => p.price);
        const min = Math.min(...prices);
        const max = Math.max(...prices);
        // A flat series has zero range; without the guard every y is NaN and the path
        // silently disappears instead of drawing a straight line.
        const range = max - min || Math.abs(max) || 1;
        const step = SPARK_W / (points.length - 1);
        return prices.map((price, i) => ({
          x: i * step,
          y: SPARK_H - ((price - min) / range) * (SPARK_H - 4) - 2,
        }));
      })();

  const line = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(' ');
  const area = `${line} L${SPARK_W},${SPARK_H} L0,${SPARK_H} Z`;

  return (
    <Svg width="100%" height={SPARK_H} viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}>
      <Defs>
        <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor={color} stopOpacity={0.28} />
          <Stop offset="100%" stopColor={color} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Path d={area} fill={`url(#${gradientId})`} />
      <Path d={line} fill="none" stroke={color} strokeWidth={1.5} />
    </Svg>
  );
};

// ── Fallback ────────────────────────────────────────────────────────────────

/**
 * What a stripped address becomes when nothing could resolve it. Not decorative:
 * this is the only remaining copy of an address the caption no longer shows.
 */
const AddressChip: React.FC<{ address: string }> = ({ address }) => {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(() => {
    copyToClipboard(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [address]);

  return (
    <TouchableOpacity style={styles.chip} onPress={copy} activeOpacity={0.7}>
      <Text style={styles.chipText}>{shortAddress(address)}</Text>
      <Icon
        name={copied ? 'Check' : 'Copy'}
        size={12}
        color={copied ? '#F4F4F5' : '#a1a1aa'}
      />
    </TouchableOpacity>
  );
};

// ── Card ────────────────────────────────────────────────────────────────────

const ResolvedCard: React.FC<{ asset: ResolvedAsset }> = ({ asset }) => {
  const { t: _copy } = _useCopy();
  const [sheetOpen, setSheetOpen] = useState(false);
  // `isPending` gates the chart, not `series.length`: an asset whose series is
  // still in flight and one that will never have a series both arrive as an
  // empty array, and only the second should draw the flat line.
  const { data: series, isPending: seriesPending } = useQuery({
    queryKey: [
      'asset-series',
      asset.assetClass,
      asset.symbol,
      asset.chainId,
      asset.pairAddress,
    ],
    queryFn: () => fetch24hSeries(asset),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    retry: 1,
  });

  const change = asset.changePercent24h;
  const positive = change == null ? true : change >= 0;

  const meta: string[] = [];
  if (asset.assetClass === 'stock') {
    if (asset.exchange) meta.push(asset.exchange);
    const cap = formatCompact(asset.marketCap);
    if (cap) meta.push(cap);
  } else {
    if (asset.chainId) meta.push(asset.chainId.toUpperCase());
    const cap = formatCompact(asset.marketCap);
    if (cap) meta.push(_copy("copy.f9c8b16a4071", { defaultValue: "MC {{value1}}", value1: cap }));
    const vol = formatCompact(asset.volume24h);
    if (vol) meta.push(_copy("copy.62c8b95e8e5e", { defaultValue: "Vol {{value1}}", value1: vol }));
  }

  return (
    <>
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.85}
        onPress={() => setSheetOpen(true)}
      >
        <View style={styles.row}>
          {asset.logo || isDhbSymbol(asset.symbol) ? (
            <Image
              source={asset.logo ? { uri: asset.logo } : DEHUB_COIN}
              style={styles.logo}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.logo, styles.logoFallback]}>
              <Text style={styles.logoFallbackText}>
                {asset.symbol.replace(/[^A-Za-z0-9]/g, '').slice(0, 3)}
              </Text>
            </View>
          )}

          <View style={styles.body}>
            <View style={styles.titleRow}>
              <Text style={styles.symbol}>{isDhbSymbol(asset.symbol) ? tokenLabel() : `$${asset.symbol}`}</Text>
              <Text style={styles.name} numberOfLines={1}>
                {isDhbSymbol(asset.symbol) ? "Riftn" : asset.name}
              </Text>
            </View>
            {meta.length > 0 && (
              <Text style={styles.meta} numberOfLines={1}>
                {meta.join(' · ')}
              </Text>
            )}
          </View>

          <View style={styles.priceCol}>
            <Text style={styles.price}>{formatPrice(asset.price)}</Text>
            {change != null && (
              <Text
                style={[
                  styles.change,
                  { color: positive ? '#F4F4F5' : '#8B8D90' },
                ]}
              >
                {positive ? '+' : ''}
                {change.toFixed(2)}%
              </Text>
            )}
          </View>
        </View>

        {!seriesPending && (
          <View style={styles.chartRow}>
            <View style={styles.chartWrap}>
              <Sparkline points={series ?? []} positive={positive} />
            </View>
            <Text style={styles.chartLabel}>24h</Text>
          </View>
        )}
      </TouchableOpacity>

      {sheetOpen && (
        <CashtagSheet
          visible={sheetOpen}
          symbol={asset.symbol}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </>
  );
};

// ── Our own token ───────────────────────────────────────────────────────────

/** Brand name, not copy: it reads the same in every language. */
const OWN_TOKEN_NAME = 'Riftn';

function isOwnTokenRef(ref: AssetRef): boolean {
  return ref.kind === 'ticker' ? isDhbSymbol(ref.value) : isDhbListingQuery(ref.value);
}

/**
 * $RIFT, $RIFTN, $DHB and $DEHUB all mean our token, and the new one is not
 * trading yet. The card shows the reference price and opens the ticker sheet.
 */
const OwnTokenComingSoonCard: React.FC = () => {
  const { t } = _useCopy();
  const [sheetOpen, setSheetOpen] = useState(false);
  return (
    <>
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.85}
        onPress={() => setSheetOpen(true)}
        testID="own-token-coming-soon"
      >
        <View style={styles.row}>
          <Image source={DEHUB_COIN} style={styles.logo} contentFit="cover" />
          <View style={styles.body}>
            <View style={styles.titleRow}>
              <Text style={styles.symbol}>$RIFT</Text>
              <Text style={styles.name} numberOfLines={1}>{OWN_TOKEN_NAME}</Text>
              <View style={styles.soonBadge}>
                <Text style={styles.soonBadgeText}>{t('hero.comingSoon', 'Coming Soon')}</Text>
              </View>
            </View>
            <Text style={styles.soonTitle}>{t('tokenLaunch.riftTitle', '$RIFT on-chain launch')}</Text>
            <Text style={styles.meta}>
              {t('cashtag.listingBody', "Riftn tokens aren't trading yet. Get an email when trading opens.")}
            </Text>
          </View>
          <Text style={styles.price}>{RIFT_REFERENCE_PRICE}</Text>
        </View>
      </TouchableOpacity>

      {sheetOpen && (
        <CashtagSheet visible={sheetOpen} symbol="RIFT" onClose={() => setSheetOpen(false)} />
      )}
    </>
  );
};

const AssetRefCardComponent: React.FC<{ assetRef: AssetRef }> = ({
  assetRef,
}) => {
  const ownToken = isOwnTokenRef(assetRef);
  const { data: asset, isLoading } = useQuery({
    queryKey: ['asset', assetRef.kind, assetRef.value],
    queryFn: () => resolveAssetRef(assetRef),
    enabled: !ownToken,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    retry: 1,
  });

  // A token launch teaser is a trading promotion the App Store build leaves out.
  if (ownToken) return IS_APP_STORE_BUILD ? null : <OwnTokenComingSoonCard />;

  if (isLoading) return <SkeletonBlock style={styles.skeleton} />;
  if (!asset) {
    // A ticker that resolved to nothing is still in the caption, so there is
    // nothing to rescue and nothing to show. A stripped address is not.
    return assetRef.strip ? <AddressChip address={assetRef.raw} /> : null;
  }
  return <ResolvedCard asset={asset} />;
};

export const AssetRefCard = memo(AssetRefCardComponent);

/** Cards for the refs a surface found, in order. */
/**
 * $RIFT, $RIFTN, $DHB and $DEHUB are one token: a post naming two of them
 * showed the same card twice.
 */
function onceForOwnToken(refs: AssetRef[]): AssetRef[] {
  const first = refs.findIndex(isOwnTokenRef);
  return refs.filter((ref, i) => i === first || !isOwnTokenRef(ref));
}

function AssetRefCardsComponent({ refs }: { refs: AssetRef[] }) {
  if (refs.length === 0) return null;
  return (
    <>
      {onceForOwnToken(refs).map((ref) => (
        <AssetRefCard key={`${ref.kind}:${ref.value}`} assetRef={ref} />
      ))}
    </>
  );
}

export const AssetRefCards = memo(AssetRefCardsComponent);

const styles = StyleSheet.create({
  card: {
    marginTop: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    paddingBottom: 6,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  logo: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  logoFallback: { alignItems: 'center', justifyContent: 'center' },
  logoFallbackText: { color: 'rgba(255,255,255,0.7)', fontSize: 10, fontWeight: '700' },
  body: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  symbol: { color: '#fff', fontSize: 14, fontWeight: '700' },
  name: { color: 'rgba(255,255,255,0.5)', fontSize: 12, flexShrink: 1 },
  meta: { color: 'rgba(255,255,255,0.4)', fontSize: 11, marginTop: 2 },
  priceCol: { alignItems: 'flex-end' },
  price: { color: '#fff', fontSize: 14, fontWeight: '600' },
  change: { fontSize: 12, fontWeight: '500', marginTop: 1 },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    paddingHorizontal: 10,
  },
  chartWrap: { flex: 1 },
  chartLabel: { color: 'rgba(255,255,255,0.3)', fontSize: 10, paddingBottom: 2 },
  skeleton: {
    height: 84,
    marginTop: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  chip: {
    marginTop: 8,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  soonBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignSelf: 'center',
  },
  soonBadgeText: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '700' },
  soonTitle: { color: '#fff', fontSize: 13, fontWeight: '600', marginTop: 4 },
  chipText: { color: 'rgba(255,255,255,0.6)', fontSize: 11, fontFamily: 'monospace' },
});

export default AssetRefCard;
