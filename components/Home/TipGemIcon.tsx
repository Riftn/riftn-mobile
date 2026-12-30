/**
 * The tip button's gem. Plain outline until this viewer tips, then the moving
 * Noto 💎 (the same animated emoji a reaction you cast plays), which swirls in
 * and throws a ring of sparkles on each fresh tip —
 * the same acknowledgement a reaction gets, so a tip never lands silently.
 * `quiet` (the strip under a post) keeps it in the strip's grey: a tipped gem
 * fills in, the way a liked thumb does, and still swirls on a fresh tip.
 * With `gift`, the gift this viewer sent sits in the diamond's place and takes a
 * small bounce as it lands.
 */
import React, { useEffect, useRef, useState } from "react";
import { Image } from "expo-image";
import { AccessibilityInfo, Animated, Easing, View } from "react-native";
import Icon from "../ui/Icon";
import { giftPicture } from "../../libs/post-gifts";
import type { TipTierKey } from "../../config/gift-tiers";

const GEM_FILL = "#22D3EE";
const GEM_STROKE = "#A5F3FC";

const SPARKLES = [0, 60, 120, 180, 240, 300].map((angle, i) => {
  const r = (angle * Math.PI) / 180;
  const d = i % 2 ? 16 : 21;
  return { x: Math.cos(r) * d, y: Math.sin(r) * d, size: i % 2 ? 7 : 9 };
});

export function TipGemIcon({ tipped, burstKey, size, color, quiet = false, counted = false, gift }: { gift?: TipTierKey; tipped: boolean; burstKey: number; size: number; color: string; quiet?: boolean; counted?: boolean }) {
  const spin = useRef(new Animated.Value(1)).current;
  const burst = useRef(new Animated.Value(1)).current;
  const [failed, setFailed] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const settle = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!burstKey || !gift || reduceMotion) return;
    const bounce = Animated.sequence([
      Animated.timing(settle, { toValue: 1.28, duration: 130, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(settle, { toValue: 1, duration: 230, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    ]);
    bounce.start();
    return () => bounce.stop();
    // Only a fresh tip bounces it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [burstKey, gift]);
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion); }, []);

  useEffect(() => {
    if (!burstKey) return;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled || reduce) return;
      spin.setValue(0);
      burst.setValue(0);
      Animated.parallel([
        Animated.timing(spin, { toValue: 1, duration: 750, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }),
        Animated.timing(burst, { toValue: 1, duration: 900, delay: 120, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]).start();
    });
    return () => { cancelled = true; };
  }, [burstKey, spin, burst]);

  if (gift && !failed) {
    return (
      <Animated.View testID={`tip-gift-${gift}`} style={{ width: size, height: size, alignItems: "center", justifyContent: "center", transform: [{ scale: settle }] }}>
        <Image
          source={{ uri: giftPicture(gift) }}
          // Gift pictures fill their frame, so a wide one drawn any larger touches the count.
          style={{ width: size * 1.12, height: size * 1.12 }}
          contentFit="contain"
          accessible={false}
          onError={() => setFailed(true)}
        />
      </Animated.View>
    );
  }

  if (!tipped) return <Icon name="Gem" size={size} color={color} />;

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["-200deg", "0deg"] });
  const scale = spin.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });

  const gem = (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={{ transform: [{ rotate }, { scale }] }}>
        {quiet ? (
          <Icon name="Gem" size={size} color={color} fill={color} />
        ) : reduceMotion || failed ? (
          <Icon name="Gem" size={size} color={GEM_STROKE} fill={GEM_FILL} strokeWidth={1.8} />
        ) : (
          // The same moving Noto emoji a reaction you cast plays (ReactionEmoji).
          <Image
            source={require("../../assets/emoji/animated/gem.webp")}
            style={{ width: size + 4, height: size + 4 }}
            contentFit="contain"
            autoplay
            accessible={false}
            onError={() => setFailed(true)}
          />
        )}
      </Animated.View>
      {/* Only while the swirl plays, as on web: at rest they sat invisible on
          every tipped post, six filled SVGs each. */}
      {burstKey > 0 && !reduceMotion && SPARKLES.map((s, i) => (
        <Animated.View
          key={i}
          pointerEvents="none"
          style={{
            position: "absolute",
            opacity: burst.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 0] }),
            transform: [
              // Curve outward while turning, so the ring reads as a swirl.
              { translateX: burst.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, s.y * 0.6, s.x] }) },
              { translateY: burst.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -s.x * 0.6, s.y] }) },
              { rotate: burst.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) },
              { scale: burst.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1.2, 0.4] }) },
            ],
          }}
        >
          <Icon name="Sparkles" size={s.size} color={quiet ? color : GEM_STROKE} fill={quiet ? color : GEM_STROKE} strokeWidth={1.5} />
        </Animated.View>
      ))}
    </View>
  );

  if (!counted) return gem;

  // Clip just before the count, leaving the other sides free to sparkle.
  // Cancel the padding so the row keeps its original spacing in either direction.
  return (
    <View pointerEvents="none" style={{
      overflow: "hidden",
      padding: 16, margin: -16,
      paddingEnd: 3, marginEnd: -3,
    }}>
      {gem}
    </View>
  );
}
