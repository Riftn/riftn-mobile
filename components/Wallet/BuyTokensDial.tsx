import React, { useEffect, useRef, useState } from "react";
import { I18nManager, Image, Pressable, Text, View, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { ChevronRight, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { useKitColors } from "../page/PageKit";
import { useBadgeTierLabel } from "../../i18n/badge-tier-label";
import { useBadgeScale } from "../../hooks/useBadgeScale";
import { useAppTheme } from "../../context/ThemeContext";
import { useUser } from "../../context/AuthContext";
import { badgeImage, badgeThresholds, getBadgeStanding } from "../../libs/misc";
import { formatCount } from "../../libs/format-count";
import { haptic } from "../../libs/haptics";
import { DHB_USD_PEG, IMAGE_MODELS, VIDEO_MODELS, videoCostUsd, withMarkup } from "../../config/ai-models.constants";
import { pictureArt, videoArt } from "./dialArt";

const muted = "rgba(255,255,255,0.74)";
const line = "rgba(255,255,255,0.13)";
const rail = "rgba(255,255,255,0.16)";
/** A badge this pack does not reach. iPhones have no grey filter, so it is faded as well. */
const notYet: ViewStyle = { opacity: 0.45, filter: [{ grayscale: 1 }] };
const tokenCoin = require("../../assets/web-icons/dehub-coin.png");
const video = VIDEO_MODELS["veo-3.1-fast"];
const picture = IMAGE_MODELS["nano-banana-pro"];
const priceOf = (usd: number) => Math.round(usd / DHB_USD_PEG);

/** What a pack makes. A pack too small for a full clip is counted in short ones. */
export function packMakes(tokens: number) {
  const long = video.maxDuration ?? 8;
  const seconds = tokens >= priceOf(videoCostUsd(video, long)) ? long : video.defaultDuration ?? 4;
  return {
    seconds,
    videos: Math.floor(tokens / priceOf(videoCostUsd(video, seconds))),
    pictures: Math.floor(tokens / priceOf(withMarkup(picture.baseCostUsd))),
  };
}

/** The stop nearest a touch, `x` measured from the left end of the rail. */
export function stopAt(x: number, width: number, stops: number, rtl = false) {
  if (width <= 0 || stops < 2) return 0;
  const share = Math.max(0, Math.min(1, x / width));
  return Math.round((rtl ? 1 - share : share) * (stops - 1));
}

export function BuyTokensHeader({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center justify-between" style={{ height: 28 }}>
      <Text accessibilityRole="header" style={{ color: "#fff", fontSize: 20, fontWeight: "700" }}>{t("tokenPacks.title", { defaultValue: "Buy tokens" })}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t("common.close", { defaultValue: "Close" })} onPress={onClose}
        style={{ width: 44, height: 44, marginEnd: -12, alignItems: "center", justifyContent: "center" }}>
        <X size={20} color="#fff" />
      </Pressable>
    </View>
  );
}

type Props = {
  packs: readonly number[];
  value: number;
  onChange: (tokens: number) => void;
  /** Tokens held today, spendable and staked. Undefined until known. */
  owned?: number;
  /** Spendable balance for the "You have" line. */
  balance?: number;
  price: string;
  payLabel: string;
  onPayWith: () => void;
  onBuy: () => void;
  busy?: boolean;
  /** A line under the "Pay with" row. */
  payNote?: string;
};

/**
 * One slider for every pack. The badge a pack unlocks sits on its stop, so the
 * buyer sees what they would wear before paying. Holders already past the
 * largest pack get a bar to their next badge instead.
 */
export function BuyTokensDial({ packs, value, onChange, owned, balance, price, payLabel, onPayWith, onBuy, busy = false, payNote }: Props) {
  const { t } = useTranslation();
  const user = useUser();
  const label = useBadgeTierLabel();
  const scale = useBadgeScale();
  const colors = useKitColors();
  const { isLight } = useAppTheme();
  const ladder = badgeThresholds(scale);
  const known = owned !== undefined;
  const held = owned ?? 0;
  const standing = (tokens: number) => getBadgeStanding(tokens, { scale, lock: user?.badgeLock, username: user?.username });
  const now = standing(held);
  const after = standing(held + value);
  const last = Math.max(1, packs.length - 1);
  const picked = Math.max(0, packs.indexOf(value));
  const large = held >= packs[packs.length - 1];
  const amount = (tokens: number) => Math.ceil(tokens).toLocaleString();
  const at = (i: number) => `${(i / last) * 100}%` as const;
  const unlocks = packs.map((pack, i) => {
    const here = standing(held + pack);
    return here.index > standing(i ? held + packs[i - 1] : held).index ? here : null;
  });
  const title = !after.tier
    ? t("tokenPacks.moreForBadge", { defaultValue: "{{amount}} more for the {{tier}} badge", amount: amount(after.remaining), tier: label(ladder[0].name) })
    : after.tier === now.tier
      ? t("tokenPacks.keep", { defaultValue: "You keep {{tier}}", tier: label(after.tier) })
      : t("tokenPacks.get", { defaultValue: "You get the {{tier}} badge", tier: label(after.tier) });
  const under = !after.tier
    ? t("tokenPacks.first", { defaultValue: "Your first badge" })
    : after.nextTier
      ? t("tokenPacks.next", { defaultValue: "{{amount}} more for {{tier}}", amount: amount(after.remaining), tier: label(after.nextTier) })
      : t("tokenPacks.top", { defaultValue: "Top tier reached" });
  const makes = packMakes(value);

  const [width, setWidth] = useState(0);
  const spot = useSharedValue(picked / last);
  useEffect(() => { spot.value = withTiming(picked / last, { duration: 160 }); }, [picked, last, spot]);
  const fill = useAnimatedStyle(() => ({ width: `${spot.value * 100}%` }));
  const current = useRef(picked);
  current.current = picked;
  function pick(i: number) {
    if (busy || i === current.current || i < 0 || i >= packs.length) return;
    current.current = i;
    haptic.select();
    onChange(packs[i]);
  }
  // Touches are measured on a box 22 wider at each end than the rail.
  const slide = (x: number) => pick(stopAt(x - 22, width - 44, packs.length, I18nManager.isRTL));
  // A pull down that starts here belongs to the drawer.
  const gesture = Gesture.Exclusive(
    Gesture.Pan().runOnJS(true).activeOffsetX([-8, 8]).failOffsetY([-8, 8]).onUpdate(event => slide(event.x)),
    Gesture.Tap().runOnJS(true).onEnd(event => slide(event.x)),
  );
  const round = colors.isMinimal ? 0 : 999;

  return (
    <View>
      <View collapsable={false} className="flex-row items-center" style={{ gap: 5, opacity: balance === undefined ? 0 : 1 }}>
        <Text style={{ color: muted, fontSize: 14 }}>{t("tokenPacks.have", { defaultValue: "You have {{amount}}", amount: (balance ?? 0).toLocaleString() })}</Text>
        <Image source={tokenCoin} accessibilityIgnoresInvertColors style={{ width: 16, height: 16 }} />
      </View>
      <View className="flex-row items-center justify-center" style={{ gap: 8, marginTop: 18, marginBottom: 10 }}>
        <Image source={tokenCoin} accessibilityIgnoresInvertColors style={{ width: 46, height: 46 }} />
        <Text accessibilityLiveRegion="polite" numberOfLines={1} maxFontSizeMultiplier={1.15}
          style={{ color: "#fff", fontSize: 52, lineHeight: 58, letterSpacing: -1.5, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{value.toLocaleString()}</Text>
      </View>
      {large && (
        <View className="flex-row items-center" style={{ gap: 12, marginHorizontal: 4, marginBottom: 12, marginTop: 6 }}>
          <Image source={after.image} resizeMode="contain" style={{ width: 44, height: 44 }} />
          <View style={{ flex: 1, height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: rail }}>
            <View style={{ height: 8, width: `${after.progress * 100}%`, backgroundColor: isLight ? "#8a6200" : "#f4d49c" }} />
          </View>
          {!!after.nextTier && <View style={notYet}><Image source={badgeImage(after.nextTier)} resizeMode="contain" style={{ width: 44, height: 44 }} /></View>}
        </View>
      )}
      <GestureDetector gesture={gesture}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t("tokenPacks.choose", { defaultValue: "Choose a pack" })}
          accessibilityValue={{ text: `${value.toLocaleString()} Tokens` }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={event => pick(picked + (event.nativeEvent.actionName === "increment" ? 1 : -1))}
          onLayout={event => setWidth(event.nativeEvent.layout.width)}
          style={{ paddingHorizontal: 22 }}
        >
          {!large && (
            <View style={{ height: 50, opacity: known ? 1 : 0 }}>
              {unlocks.map((badge, i) => {
                if (!badge) return null;
                const size = i === picked ? 46 : 36;
                return (
                  <View key={packs[i]} style={[{ position: "absolute", bottom: 2, start: at(i), marginStart: -size / 2 }, i > picked && notYet]}>
                    <Image source={badge.image} resizeMode="contain" style={{ width: size, height: size }} />
                  </View>
                );
              })}
            </View>
          )}
          <View style={{ height: 44 }}>
            <View style={{ position: "absolute", top: 19, start: 0, end: 0, height: 6, borderRadius: 3, backgroundColor: rail }} />
            <Animated.View style={[{ position: "absolute", top: 19, start: 0, height: 6 }, fill]}>
              <View style={{ flex: 1, borderRadius: 3, backgroundColor: "#fff" }} />
            </Animated.View>
            {packs.map((pack, i) => (
              <View key={pack} style={{ position: "absolute", top: 18, start: at(i), width: 8, height: 8, marginStart: -4, borderRadius: round, backgroundColor: i <= picked ? "#fff" : "rgba(255,255,255,0.68)" }} />
            ))}
            {/* The knob rides the end of a box as wide as the fill, which keeps it right in both reading directions. */}
            <Animated.View style={[{ position: "absolute", top: 8, start: 0, height: 28 }, fill]}>
              <View style={{ position: "absolute", end: -14, width: 28, height: 28, borderRadius: round, borderWidth: 1.5, borderColor: "#fff", backgroundColor: "#121214", padding: 3.5 }}>
                <View style={[{ flex: 1, borderRadius: round }, { backgroundColor: colors.activeBg }]} />
              </View>
            </Animated.View>
          </View>
          <View style={{ height: 20 }}>
            {packs.map((pack, i) => (
              <Text key={pack} maxFontSizeMultiplier={1.1} style={{ position: "absolute", start: at(i), width: 48, marginStart: -24, textAlign: "center", fontSize: 13, color: i === picked ? "#fff" : muted, fontWeight: i === picked ? "700" : "500" }}>{formatCount(pack)}</Text>
            ))}
          </View>
        </View>
      </GestureDetector>
      <View style={{ marginTop: 12, opacity: known ? 1 : 0 }}>
        <Text accessibilityLiveRegion="polite" style={{ color: "#fff", fontSize: 15, fontWeight: "700", textAlign: "center" }}>{title}</Text>
        <Text style={{ color: muted, fontSize: 13, textAlign: "center" }}>{under}</Text>
      </View>
      <View style={{ marginTop: 14, paddingTop: 12, paddingBottom: 6, borderTopWidth: 1, borderBottomWidth: 1, borderColor: line }}>
        <Text style={{ color: muted, fontSize: 13, marginBottom: 4 }}>{t("tokenPacks.enough", { defaultValue: "Enough for one of these" })}</Text>
        <Makes art={videoArt} what={t("tokenPacks.videos", { defaultValue: "{{amount}} videos", count: makes.videos, amount: makes.videos.toLocaleString() })}
          model={t("tokenPacks.clip", { defaultValue: "{{model}}, {{seconds}} seconds", model: video.name, seconds: makes.seconds })} />
        <Makes art={pictureArt} what={t("tokenPacks.pictures", { defaultValue: "{{amount}} pictures", count: makes.pictures, amount: makes.pictures.toLocaleString() })}
          model={picture.name} />
      </View>
      <Pressable accessibilityRole="button" onPress={onPayWith} className="flex-row items-center justify-between" style={{ minHeight: 44, gap: 12 }}>
        <Text style={{ color: muted, fontSize: 14 }}>{t("tokenPacks.payWith", { defaultValue: "Pay with" })}</Text>
        <View className="flex-shrink flex-row items-center" style={{ gap: 4 }}>
          <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700", flexShrink: 1, textAlign: "right" }}>{payLabel}</Text>
          <ChevronRight size={16} color="#fff" style={I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined} />
        </View>
      </Pressable>
      {!!payNote && <Text style={{ color: muted, fontSize: 13, marginBottom: 8 }}>{payNote}</Text>}
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={onBuy}
        style={({ pressed }) => ({ marginTop: 4, opacity: busy ? 0.45 : pressed ? 0.85 : 1 })}>
        <View style={{ minHeight: 46, borderRadius: colors.isMinimal ? 0 : 10, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.activeBg }}>
          <Text style={{ color: colors.activeInk, fontSize: 15, fontWeight: "700", textAlign: "center" }}>
            {t("tokenPacks.buy", { defaultValue: "Buy {{amount}} tokens for {{price}}", amount: value.toLocaleString(), price })}
          </Text>
        </View>
      </Pressable>
      <Text style={{ color: muted, fontSize: 13, marginTop: 10, textAlign: "center" }}>
        {known && after.tier && !after.grandfathered
          ? t("tokenPacks.wear", { defaultValue: "You wear the badge while you hold {{amount}} tokens.", amount: after.currentThreshold >= 1e6 ? formatCount(after.currentThreshold) : after.currentThreshold.toLocaleString() })
          : t("tokenPacks.once", { defaultValue: "One payment. It never renews." })}
      </Text>
    </View>
  );
}

function Makes({ art, what, model }: { art: string; what: string; model: string }) {
  return (
    <View className="flex-row items-center" style={{ gap: 12, paddingVertical: 7 }}>
      <Image source={{ uri: art }} accessibilityIgnoresInvertColors style={{ width: 40, height: 40, borderRadius: 8 }} />
      <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700", flex: 1 }}>{what}</Text>
      <Text style={{ color: muted, fontSize: 13 }}>{model}</Text>
    </View>
  );
}
