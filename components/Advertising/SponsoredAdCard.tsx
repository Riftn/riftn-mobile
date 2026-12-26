import { openExternalLink } from "../../libs/links.utils";
import { useTranslation as _useCopy } from 'react-i18next';
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AdResponse } from './AdResponse';
import { useSilenceOnRelease } from "../../hooks/useSilenceOnRelease";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Image } from "expo-image";
import { VideoView, useVideoPlayer } from "expo-video";
import { shareAudioWhenSilent } from "../../libs/videoAudioMixing";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import type { ServedAd } from "../../hooks/useAds";
import {
  hasTrackedAdEvent,
  trackAdEvent,
} from "../../hooks/useAdServing";
import { useFocusedInterval } from "../../hooks/useFocusedInterval";
import { FrostCard } from "../theme/CardFrost";
import { useAppTheme } from "../../context/ThemeContext";
import { usePersonLookup } from "../../hooks/usePersonName";
import { getAvatarUrl } from "../../libs/misc";
import { isRawId, personName } from "../../libs/person-name";
import AccountBadge from "../common/AccountBadge";
import PersonAvatar from "../common/PersonAvatar";
import { MINIMAL_HAIRLINE, MINIMAL_INSET, MINIMAL_TAB_LINE } from "../../theme/minimal";

interface SponsoredAdCardProps {
  ad: ServedAd;
  /** How the posts around it are framed. Without one it draws its own. */
  frame?: StyleProp<ViewStyle>;
}

function SponsoredAdVideo({ uri, pauseRef }: { uri: string; pauseRef: React.MutableRefObject<(() => void) | null> }) {
  const player = useVideoPlayer(uri, (instance) => {
    shareAudioWhenSilent(instance);
    instance.loop = true;
    instance.muted = true;
    instance.play();
  });
  useSilenceOnRelease(player);
  useEffect(() => {
    pauseRef.current = () => player.pause();
    return () => { pauseRef.current = null; };
  }, [player, pauseRef]);

  return (
    <VideoView
      player={player}
      style={{ width: "100%", height: "100%" }}
      nativeControls
      contentFit="contain"
    />
  );
}

/** Native presentation and viewability tracking for a served POVR creative. */
function SponsoredAdCard({ ad, frame }: SponsoredAdCardProps) {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const pauseRef = useRef<(() => void) | null>(null);
  const containerRef = useRef<View | null>(null);
  const visibleSinceRef = useRef<number | null>(null);
  const impressionSentRef = useRef(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const { height: viewportHeight } = useWindowDimensions();
  const { isMinimal, isLight } = useAppTheme();

  // Whether the impression for this creative is still owed. State rather than
  // a bare ref so the measuring loop below can stop the moment it is sent.
  const [impressionOwed, setImpressionOwed] = useState(
    () => !!ad.token && !hasTrackedAdEvent(ad, "impression"),
  );
  useEffect(() => {
    impressionSentRef.current = hasTrackedAdEvent(ad, "impression");
    visibleSinceRef.current = null;
    // A preview has no token: nothing to count.
    setImpressionOwed(!!ad.token && !impressionSentRef.current);
  }, [ad]);

  const checkViewability = useCallback(() => {
    containerRef.current?.measureInWindow((_x, y, _width, height) => {
      if (!height || impressionSentRef.current) return;
      const visibleTop = Math.max(0, y);
      const visibleBottom = Math.min(viewportHeight, y + height);
      const visibleRatio = Math.max(0, visibleBottom - visibleTop) / height;

      if (visibleRatio < 0.5) {
        visibleSinceRef.current = null;
        return;
      }

      const now = Date.now();
      visibleSinceRef.current ??= now;
      if (now - visibleSinceRef.current >= 1000) {
        impressionSentRef.current = true;
        setImpressionOwed(false);
        trackAdEvent(ad, "impression");
      }
    });
  }, [ad, viewportHeight]);

  // Four native measurements a second, but only while the impression is still
  // owed AND the host screen is the one on screen. A card that never reached
  // half-visible — below the fold, or on a post left in the stack — used to
  // keep measuring for as long as it was mounted.
  useEffect(() => {
    if (impressionOwed) checkViewability();
  }, [impressionOwed, checkViewability]);
  useFocusedInterval(checkViewability, impressionOwed ? 250 : null);

  const openAdvert = useCallback(() => {
    trackAdEvent(ad, "click");
    if (!ad.ctaUrl) return;
    const url = /^https?:\/\//i.test(ad.ctaUrl) ? ad.ctaUrl : `https://${ad.ctaUrl}`;
    void openExternalLink(url);
  }, [ad]);

  // The ad says who paid for it, the way posts do.
  const person = usePersonLookup(ad.advertiserWallet);
  const name = person ? personName(person) : isRawId(ad.advertiser) ? "" : ad.advertiser;

  // Every shape is shown whole. One that came without its size is measured.
  const known = ad.width && ad.height ? ad.width / ad.height : null;
  const [measured, setMeasured] = useState<{ url: string | null; ratio: number } | null>(null);
  const ratio = known ?? (measured?.url === ad.mediaUrl ? measured.ratio : null);
  const measure = known ? undefined : ({ source }: { source: { width: number; height: number } }) => {
    if (source.width && source.height) setMeasured({ url: ad.mediaUrl, ratio: source.width / source.height });
  };
  const aspectRatio = ratio ?? 16 / 9;
  // A full height video fits on the screen instead of running off it.
  const maxWidth = Math.min(viewportHeight * 0.7, 720) * aspectRatio;
  const hasMedia = ad.kind !== "text" && !!ad.mediaUrl;

  return (
    <FrostCard style={frame}>
    <Pressable
      ref={containerRef}
      onPress={openAdvert}
      accessibilityRole="link"
      accessibilityLabel={[name, ad.headline].filter(Boolean).join(": ")}
      // Minimal: laid out like a minimal FeedCard — no box, text at the 16pt
      // inset, the creative edge to edge and one hairline under the whole ad.
      // The parent drops its side padding in minimal so this spans the screen.
      // Elsewhere: a thin outline and no fill; none in the light themes.
      style={({ pressed }) => (isMinimal && !frame ? {
        opacity: pressed ? 0.82 : 1,
        paddingTop: 14,
        paddingHorizontal: MINIMAL_INSET,
        paddingBottom: 14,
        borderBottomWidth: 1,
        borderBottomColor: MINIMAL_HAIRLINE,
      } : { opacity: pressed ? 0.82 : 1, ...(frame ? null : isLight ? styles.open : styles.box) })}
    >
      <View style={styles.head}>
        <PersonAvatar person={person} size={32} name={name} uri={person?.avatarImageUrl ? getAvatarUrl(person.avatarImageUrl, 32) : undefined} />
        <View style={styles.who}>
          <View style={styles.nameRow}>
            <Text style={[styles.strong, { flexShrink: 1 }]} numberOfLines={1}>{name}</Text>
            <AccountBadge lookupId={ad.advertiserWallet} size={14} lineHeight={20} />
          </View>
          <Text style={styles.small}>{t("ads.sponsored")}</Text>
        </View>
        <View style={styles.tag}>
          <Text style={styles.tagText}>{_copy("copy.c7bf4bbdbcd8", { defaultValue: "AD" })}</Text>
        </View>
      </View>

      {hasMedia && (
        <View
          // Minimal has no set width, so the negative margin widens it to the
          // screen instead of just shifting a fixed box left.
          style={isMinimal
            ? { aspectRatio, marginHorizontal: -MINIMAL_INSET, overflow: "hidden", backgroundColor: "#000000" }
            : [styles.media, { aspectRatio, maxWidth }]}
        >
          {ad.kind === "video" && videoPlaying ? (
            <SponsoredAdVideo uri={ad.mediaUrl!} pauseRef={pauseRef} />
          ) : ad.kind === "image" ? (
            <Image
              source={{ uri: ad.mediaUrl! }}
              style={{ width: "100%", height: "100%" }}
              contentFit="contain"
              transition={150}
              onLoad={measure}
            />
          ) : (
            <Pressable
              onPress={(event) => {
                event.stopPropagation();
                setVideoPlaying(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={t("ads.playAdVideo")}
              style={styles.playSeat}
            >
              {ad.thumbnailUrl && (
                <Image
                  source={{ uri: ad.thumbnailUrl }}
                  style={{ position: "absolute", inset: 0 }}
                  contentFit="contain"
                  onLoad={measure}
                />
              )}
              <View style={styles.play}>
                <Ionicons name="play" size={22} color="#FFFFFF" />
              </View>
            </Pressable>
          )}
        </View>
      )}

      <View style={hasMedia && (ad.headline || ad.body || ad.ctaUrl) ? { paddingTop: 12 } : undefined}>
        {!!ad.headline && (
          <Text style={styles.strong}>
            {ad.headline}
          </Text>
        )}
        {!!ad.body && (
          <Text style={styles.body} numberOfLines={3}>
            {ad.body}
          </Text>
        )}
        {!!ad.ctaUrl && (
          <View
            style={[styles.button, isMinimal && { borderRadius: 0, borderColor: MINIMAL_TAB_LINE, backgroundColor: "transparent" }]}
          >
            <Text style={styles.strong}>
              {ad.ctaLabel || _copy("copy.1445799c033a", { defaultValue: "Learn more" })}
            </Text>
            <Ionicons name="open-outline" size={14} color="#E4E4E7" />
          </View>
        )}
      </View>
    </Pressable>
    {!!ad.token && <AdResponse key={ad.serveId} serve={ad.serveId} advertiser={name} pause={() => pauseRef.current?.()} />}
    </FrostCard>
  );
}

const styles = StyleSheet.create({
  open: { paddingVertical: 12 },
  box: { padding: 12, borderWidth: 1, borderRadius: 12, borderColor: "rgba(255,255,255,0.12)" },
  head: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  who: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: "row", alignItems: "center" },
  strong: { color: "#FFFFFF", fontSize: 14, lineHeight: 20, fontWeight: "600" },
  small: { color: "#D4D4D8", fontSize: 12, lineHeight: 16 },
  body: { color: "#D4D4D8", fontSize: 14, lineHeight: 20, marginTop: 4 },
  tag: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, borderWidth: 1, borderColor: "rgba(255,255,255,0.24)" },
  tagText: { color: "#FFFFFF", fontSize: 11, lineHeight: 15, fontWeight: "700" },
  media: { width: "100%", alignSelf: "center", overflow: "hidden", borderRadius: 10, backgroundColor: "rgba(255,255,255,0.06)" },
  playSeat: { width: "100%", height: "100%", alignItems: "center", justifyContent: "center" },
  play: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "rgba(0,0,0,0.6)" },
  button: { marginTop: 12, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.08)" },
});

// Memoised: the list of posts under it draws one card at a time, and each of
// those renders of the parent would otherwise redraw the ad too.
export default React.memo(SponsoredAdCard);
