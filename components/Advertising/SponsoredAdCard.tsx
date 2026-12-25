import { openExternalLink } from "../../libs/links.utils";
import { useTranslation as _useCopy } from 'react-i18next';
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AdResponse } from './AdResponse';
import { useSilenceOnRelease } from "../../hooks/useSilenceOnRelease";
import {
  Pressable,
  Text,
  View,
  useWindowDimensions,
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
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_HAIRLINE, MINIMAL_INSET, MINIMAL_TAB_LINE } from "../../theme/minimal";

interface SponsoredAdCardProps {
  ad: ServedAd;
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
      contentFit="cover"
    />
  );
}

/** Native presentation and viewability tracking for a served POVR creative. */
function SponsoredAdCard({ ad }: SponsoredAdCardProps) {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const pauseRef = useRef<(() => void) | null>(null);
  const containerRef = useRef<View | null>(null);
  const visibleSinceRef = useRef<number | null>(null);
  const impressionSentRef = useRef(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const { height: viewportHeight } = useWindowDimensions();
  const { isMinimal, theme, isLight } = useAppTheme();

  // Whether the impression for this creative is still owed. State rather than
  // a bare ref so the measuring loop below can stop the moment it is sent.
  const [impressionOwed, setImpressionOwed] = useState(
    () => !hasTrackedAdEvent(ad, "impression"),
  );
  useEffect(() => {
    impressionSentRef.current = hasTrackedAdEvent(ad, "impression");
    visibleSinceRef.current = null;
    setImpressionOwed(!impressionSentRef.current);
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

  const aspectRatio = ad.width && ad.height ? ad.width / ad.height : 16 / 9;
  const hasMedia = ad.kind !== "text" && !!ad.mediaUrl;

  return (
    <View>
    <Pressable
      ref={containerRef}
      onPress={openAdvert}
      accessibilityRole="link"
      accessibilityLabel={`${ad.advertiser}: ${ad.headline}`}
      // Minimal: laid out like a minimal FeedCard — no box, text at the 16pt
      // inset, the creative edge to edge and one hairline under the whole ad.
      // The parent drops its side padding in minimal so this spans the screen.
      // System: the same thin outline as its posts, no fill; none in System Light.
      className={isMinimal ? undefined : theme === "system" ? (isLight ? "py-3" : "rounded-2xl border border-white/10 p-3") : "rounded-2xl border border-theme-neutrals-700 bg-theme-neutrals-800/50 p-3"}
      style={({ pressed }) => (isMinimal ? {
        opacity: pressed ? 0.82 : 1,
        paddingTop: 14,
        paddingHorizontal: MINIMAL_INSET,
        paddingBottom: 14,
        borderBottomWidth: 1,
        borderBottomColor: MINIMAL_HAIRLINE,
      } : { opacity: pressed ? 0.82 : 1 })}
    >
      <View className="mb-2 flex-row items-center gap-2">
        <View className="h-8 w-8 items-center justify-center rounded-full bg-theme-neutrals-700">
          <Ionicons name="megaphone-outline" size={16} color="#D4D4D8" />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-semibold text-theme-neutrals-100" numberOfLines={1}>
            {ad.advertiser}
          </Text>
          <Text className="text-[11px] text-theme-neutrals-400">{t("ads.sponsored")}</Text>
        </View>
        <View className="rounded bg-yellow-500 px-1.5 py-0.5">
          <Text className="text-xs font-bold text-black">{_copy("copy.c7bf4bbdbcd8", { defaultValue: "AD" })}</Text>
        </View>
      </View>

      {hasMedia && (
        <View
          // Minimal drops w-full so the negative margin widens it to the screen
          // instead of just shifting a fixed-width box left.
          className={isMinimal ? "overflow-hidden bg-black" : "w-full overflow-hidden rounded-xl bg-theme-neutrals-900"}
          style={isMinimal ? { aspectRatio, marginHorizontal: -MINIMAL_INSET } : { aspectRatio }}
        >
          {ad.kind === "video" && videoPlaying ? (
            <SponsoredAdVideo uri={ad.mediaUrl!} pauseRef={pauseRef} />
          ) : ad.kind === "image" ? (
            <Image
              source={{ uri: ad.mediaUrl! }}
              style={{ width: "100%", height: "100%" }}
              contentFit="cover"
              transition={150}
            />
          ) : (
            <Pressable
              onPress={(event) => {
                event.stopPropagation();
                setVideoPlaying(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={t("ads.playAdVideo")}
              className="h-full w-full items-center justify-center"
            >
              {ad.thumbnailUrl && (
                <Image
                  source={{ uri: ad.thumbnailUrl }}
                  style={{ position: "absolute", inset: 0 }}
                  contentFit="cover"
                />
              )}
              <View className="h-12 w-12 items-center justify-center rounded-xl bg-black/60">
                <Ionicons name="play" size={22} color="#FFFFFF" />
              </View>
            </Pressable>
          )}
        </View>
      )}

      <View className={hasMedia ? "pt-3" : undefined}>
        <Text className="text-sm font-semibold leading-5 text-theme-neutrals-100">
          {ad.headline}
        </Text>
        {!!ad.body && (
          <Text className="mt-1 text-sm leading-5 text-theme-neutrals-400" numberOfLines={3}>
            {ad.body}
          </Text>
        )}
        {!!ad.ctaUrl && (
          <View
            className={isMinimal
              ? "mt-3 self-start flex-row items-center gap-1.5 border px-4 py-2.5"
              : "mt-3 self-start flex-row items-center gap-1.5 rounded-xl border border-theme-neutrals-700 bg-theme-neutrals-700/60 px-4 py-2.5"}
            style={isMinimal ? { borderColor: MINIMAL_TAB_LINE } : undefined}
          >
            <Text className="text-sm font-medium text-theme-neutrals-100">
              {ad.ctaLabel || _copy("copy.1445799c033a", { defaultValue: "Learn more" })}
            </Text>
            <Ionicons name="open-outline" size={14} color="#E4E4E7" />
          </View>
        )}
      </View>
    </Pressable>
    <AdResponse key={ad.serveId} serve={ad.serveId} advertiser={ad.advertiser} pause={() => pauseRef.current?.()} />
    </View>
  );
}

// Memoised: the list of posts under it draws one card at a time, and each of
// those renders of the parent would otherwise redraw the ad too.
export default React.memo(SponsoredAdCard);
