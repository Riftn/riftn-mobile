import { outsideImage } from "../../libs/outside-image";
import { LinkLook, useImmersiveLook } from '../Home/ImmersiveLooks';
import SkeletonBlock from '../Feed/SkeletonBlock';
import { IS_APP_STORE_BUILD } from "../../config/storefront";
/**
 * Outside Link Preview
 * ====================
 * OG-style card for the first non-DeHub URL found in a block of text — the
 * mobile counterpart of web's FeedLinkPreviews / ChatLinkPreviews. `DehubLinkCard`
 * already gives our own entity links (post, store, stage, bounty, …) a rich
 * native card; everything else used to arrive as a dead wall of text with no
 * hint of what it pointed at, in every surface that renders user content.
 *
 * Kept to the first external link only, matching web's "keep it lightweight"
 * precedent: fetching and rendering a preview for every link in a long
 * caption or a busy chat thread is a lot of unwanted layout shift for very
 * little payoff.
 */
import React, { memo, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import { runWhenSettled } from '../../libs/run-when-settled';
import { Image } from 'expo-image';
import Icon from '../ui/Icon';
import { openInApp } from '../../libs/links.utils';
import { reportPostEvent } from '../../services/post-stats.service';
import { parseDehubLink } from '../../libs/dehub-links';
import { fetchLinkPreview, extractUrlsFromText, getLinkPreviewFavicon, peekLinkPreview, subscribeLinkPreviewRefresh, type LinkPreviewData } from '../../libs/link-preview';
import { useAppTheme } from '../../context/ThemeContext';
import { minimalFlat } from '../../theme/minimal';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { ScreenNames } from '../../navigation/ScreenNames';
import { fetchAppByDomain, type MiniAppListing } from '../../services/miniapps.service';
import { parsePredictionLink } from '../../libs/predictions';
import PredictionDetails from './PredictionDetails';
import { parseRichLink } from '../../libs/rich-links';
import RichLinkCard from './RichLinkCard';
import SpotifyCard from './SpotifyCard';
import { parseSpotifyLink } from '../../libs/spotify';

/** The first URL in the text that isn't one of our own entity links. */
/** The link whose card a post shows, if it shows one. */
export function firstExternalUrl(text?: string | null, hidden?: string[] | null): string | null {
  if (!text) return null;
  for (const url of extractUrlsFromText(text)) {
    // A link whose preview the poster closed gets no card.
    if (!parseDehubLink(url) && !hidden?.includes(url)) return url;
  }
  return null;
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

interface LinkPreviewCardProps {
  text?: string | null;
  /**
   * Extra layout for the card and its skeleton. A chat bubble sizes itself to
   * its text, so a card with no intrinsic width collapses there — the DM bubble
   * passes a fixed width the same way it does for the asset card.
   */
  style?: StyleProp<ViewStyle>;
  /** The post this card sits in; a tap counts as a link click in its stats. */
  statsTokenId?: string | number | null;
  /** The post's `hiddenLinkPreviews`: links whose card the poster closed. */
  hidden?: string[] | null;
  /** Composer only: draws an X that closes this link's card. */
  onRemove?: (url: string) => void;
  /** The post already shows a video or photo: the link is one small row. */
  small?: boolean;
}

const LinkPreviewCardComponent: React.FC<LinkPreviewCardProps> = ({ text, style, statsTokenId, hidden, onRemove, small = false }) => {
  // The URL regex is a wide unicode pattern; run it per caption, not per render.
  const url = useMemo(() => firstExternalUrl(text, hidden), [text, hidden]);
  // A link this session has already read draws at its final size on the first
  // frame. Feed cards remount every time they scroll back into the render
  // window, and starting each one as a short skeleton that grew into the real
  // card once the scroll settled moved every post below it, mid-read.
  const [preview, setPreview] = useState<LinkPreviewData | null>(() => (url ? peekLinkPreview(url) : null));
  const [loading, setLoading] = useState(() => !!url && !peekLinkPreview(url));
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const [failedFavicon, setFailedFavicon] = useState<string | null>(null);
  const { isMinimal, skin } = useAppTheme();
  const look = useImmersiveLook();
  // A link to a registered mini app's own site opens the app, the way a
  // shared link does on Farcaster, instead of leaving for the browser.
  const [app, setApp] = useState<MiniAppListing | null>(null);
  const navigation = useNavigation<any>();
  const { t } = useTranslation();
  // Bumped when this link is refreshed from a post menu, so the card re-reads it.
  const [refreshes, setRefreshes] = useState(0);

  useEffect(() => {
    if (!url) return;
    return subscribeLinkPreviewRefresh((refreshed) => { if (refreshed === url) setRefreshes((n) => n + 1); });
  }, [url]);

  useEffect(() => {
    let cancelled = false;
    const known = url && refreshes === 0 ? peekLinkPreview(url) : null;
    setLoading(!!url && !known);
    setPreview(known);
    setApp(null);
    if (!url) return;
    // Not while the feed is still moving: the fetch, its parse and the card
    // swap can all wait for the scroll to settle. A known preview is already
    // on screen; only a market's live odds are worth reading again.
    const cancel = runWhenSettled(() => {
      let host = '';
      try {
        host = new URL(url).hostname;
      } catch {
        /* unreadable host: no app lookup */
      }
      if (!parsePredictionLink(url) && !parseRichLink(url)) void fetchAppByDomain(host).then((row) => {
        if (!cancelled) setApp(row);
      });
      if (known && !known.prediction) return;
      fetchLinkPreview(url).then((data) => {
        if (cancelled) return;
        setPreview(data);
        setLoading(false);
      });
    });
    return () => {
      cancelled = true;
      cancel();
    };
  }, [url, refreshes]);

  if (!url) return null;
  // The composer's X: closes this link's card, and the post goes out without it.
  const withClose = (node: React.ReactElement) => {
    if (!onRemove) return node;
    return (
      <View style={styles.closeWrap}>
        {node}
        <TouchableOpacity
          onPress={() => onRemove(url)}
          style={styles.close}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={t('common.remove', 'Remove')}
        >
          <Icon name="X" size={14} color="rgba(255,255,255,0.85)" />
        </TouchableOpacity>
      </View>
    );
  };
  // Shaped like the card most links turn into (a share image over two lines
  // of copy, or a square beside them on glass), so the swap is close to the
  // same height when a preview does have to be read.
  if (loading) {
    if (small) return <View style={styles.smallRow}><SkeletonBlock style={styles.smallMedia} /></View>;
    if (style) return withClose(<SkeletonBlock style={[styles.skeleton, isMinimal && styles.minimalSkeleton, style]} />);
    return (
      <View style={styles.skeletonCard}>
        <SkeletonBlock style={[styles.skeletonImage, isMinimal && styles.minimalSkeleton]} />
        <SkeletonBlock style={[styles.skeletonBody, isMinimal && styles.minimalSkeleton]} />
      </View>
    );
  }
  if (!preview) return null;
  if (preview.rich) return withClose(<RichLinkCard preview={{ ...preview, rich: preview.rich }} style={style} />);
  const spotify = parseSpotifyLink(preview.url);
  if (spotify) return withClose(<SpotifyCard preview={preview} link={spotify} style={style} statsTokenId={statsTokenId} />);

  const showImage = !!preview.image && preview.image !== failedImage;
  const favicon = getLinkPreviewFavicon(preview.url);
  const domain = domainOf(preview.url);
  const hasTitle = !!preview.title && preview.title !== domain;

  const open = () => {
    reportPostEvent(statsTokenId, 'link');
    if (app) navigation.navigate(ScreenNames.MiniApp, { slug: app.slug, from: 'feed', url: preview.url });
    else openInApp(preview.url);
  };
  // Live odds need their own room.
  if (small && !preview.prediction) {
    const title = app?.name || (hasTitle ? preview.title : domain);
    return (
      <TouchableOpacity activeOpacity={0.85} accessibilityRole={app ? 'button' : 'link'} style={styles.smallRow} onPress={open}>
        <View style={styles.smallMedia}>
          {showImage ? (
            <Image source={{ uri: outsideImage(preview.image!) }} recyclingKey={preview.image} style={styles.smallImage} contentFit="cover" onError={() => setFailedImage(preview.image)} />
          ) : favicon && failedFavicon !== favicon ? (
            <Image source={{ uri: favicon }} recyclingKey={favicon} style={styles.smallFavicon} contentFit="contain" onError={() => setFailedFavicon(favicon)} accessible={false} />
          ) : <Icon name="Globe" size={20} color="#808089" />}
        </View>
        <View style={styles.copy}>
          <Text style={styles.smallTitle} numberOfLines={1}>{title}</Text>
          {title !== domain && <Text style={styles.smallSite} numberOfLines={1}>{domain}</Text>}
        </View>
      </TouchableOpacity>
    );
  }
  if (look && showImage && !preview.prediction && !onRemove) {
    return <LinkLook image={outsideImage(preview.image!)} site={app?.name || domain} title={look.words || !hasTitle ? undefined : preview.title} onPress={open} onError={() => setFailedImage(preview.image)} />;
  }

  // Minimal: no card. The image spans the text column and the site, title and
  // description sit under it flush with the post text, so nothing is boxed.
  return withClose(
    <TouchableOpacity
      activeOpacity={0.85}
      accessibilityRole={app ? 'button' : 'link'}
      style={[styles.card, isMinimal && minimalFlat, style]}
      onPress={open}
    >
      {showImage && (
        <Image source={{ uri: outsideImage(preview.image!) }} recyclingKey={preview.image} style={[styles.image, isMinimal && styles.minimalImage]} contentFit="cover" onError={() => setFailedImage(preview.image)} />
      )}
      <View style={[styles.body, isMinimal && styles.minimalBody]}>
        <View style={styles.sourceRow}>
          {/* The tile stands there before its icon does: it used to grow in
              later and move everything under the card. */}
          {!showImage && favicon && (
            <View style={styles.sourceTile} pointerEvents="none" accessible={false}>
              {failedFavicon === favicon ? <Icon name="Globe" size={24} color="#808089" /> : (
                <Image
                  source={{ uri: favicon }}
                  recyclingKey={favicon}
                  style={styles.favicon}
                  contentFit="contain"
                  transition={160}
                  onError={() => setFailedFavicon(favicon)}
                  accessible={false}
                />
              )}
            </View>
          )}
          <View style={styles.copy}>
            <View style={styles.eyebrowRow}>
              <Icon name={app ? 'LayoutGrid' : 'ExternalLink'} size={11} color="#808089" />
              <Text style={[styles.eyebrow, !hasTitle && styles.title]} numberOfLines={1}>
                {app ? `${app.name} · ${t('miniApps.card.open')}` : showImage ? preview.siteName || domain : domain}
              </Text>
            </View>
            {hasTitle && <Text style={styles.title} numberOfLines={preview.prediction ? undefined : showImage ? 1 : 2}>
              {preview.title}
            </Text>}
            {!!preview.description && (
              <Text style={styles.description} numberOfLines={2}>
                {preview.description}
              </Text>
            )}
            {/* Live betting odds stay off the iPhone app (App Store 5.3). */}
            {!IS_APP_STORE_BUILD && <PredictionDetails preview={preview} />}
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  closeWrap: { position: 'relative' },
  close: {
    position: 'absolute',
    top: 16,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.25)',
    zIndex: 2,
  },
  card: {
    marginTop: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  image: { width: '100%', aspectRatio: 1.91, backgroundColor: 'rgba(255,255,255,0.05)' },
  body: { paddingHorizontal: 12, paddingBottom: 12, paddingTop: 14 },
  sourceRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sourceTile: { width: 56, height: 56, flexShrink: 0, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' },
  favicon: { width: 32, height: 32 },
  copy: { flex: 1, minWidth: 0 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 2 },
  eyebrow: { color: '#808089', fontSize: 11, fontWeight: '600', flexShrink: 1 },
  title: { color: '#fff', fontSize: 13, fontWeight: '600' },
  description: { color: '#a1a1aa', fontSize: 12, marginTop: 2, lineHeight: 16 },
  smallRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 44, marginTop: 8 },
  smallMedia: { width: 56, height: 44, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' },
  smallImage: { width: '100%', height: '100%' },
  smallFavicon: { width: 24, height: 24 },
  smallTitle: { color: '#fff', fontSize: 14, lineHeight: 20, fontWeight: '600' },
  smallSite: { color: '#a1a1aa', fontSize: 12, lineHeight: 16 },
  skeleton: {
    height: 68,
    marginTop: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  skeletonCard: { marginTop: 8, gap: 8 },
  skeletonImage: { width: '100%', aspectRatio: 1.91, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.05)' },
  skeletonBody: { height: 56, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.05)' },
  minimalImage: { backgroundColor: 'rgba(255,255,255,0.04)' },
  minimalBody: { paddingHorizontal: 0, paddingTop: 8, paddingBottom: 0 },
  minimalSkeleton: { backgroundColor: 'rgba(255,255,255,0.04)' },
});

export default memo(LinkPreviewCardComponent);
