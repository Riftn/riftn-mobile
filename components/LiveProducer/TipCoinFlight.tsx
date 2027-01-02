/**
 * A tip over a live: a glass card says who sent it, how much and what they
 * wrote, and coins leave it for the streamer's picture.
 *
 * The picture stays clear: the card sits in the lower left, above the chat,
 * and the coins are small. A bigger tip sends more coins, counts its amount up
 * and wears a bright edge. It never takes over the screen.
 *
 * A small gift (100 to 900) gets one quiet line, its icon beside the amount, and
 * no coins: the icon flying up from the heart button is the show.
 *
 * The card and every coin run on Reanimated shared values, so a tip cannot
 * make the video under it stutter. Nothing here takes a tap off the player or
 * the chat, and anyone who asked for less motion gets the card with a fade and
 * no coins.
 */
import React, { memo, useEffect, useRef, useState } from "react";
import { Image } from "expo-image";
import { StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import type { TipAnimationItem } from "../../hooks/useTipAnimations";
import { tierByKey } from "../../config/gift-tiers";
import { COIN_FLIGHT_ENTER_MS, COIN_FLIGHT_LEAVE_MS, coinFlightPlan, coinPose, type CoinFlightPlan } from "../../libs/coin-flight";
import { tipperHasName } from "../../libs/gift-layer";
import { giftPicture } from "../../libs/post-gifts";
import { getAvatarUrl, getWalletAvatarUrl } from "../../libs/misc";
import Avatar from "../common/Avatar";
import { DhbCoin } from "../common/DhbCoin";

/** Left edge to the middle of the coin mark on the card. */
const MARK_X = 12 + 12 + 16;
/** Top of the card to the middle of the coin mark. */
const MARK_Y = 12 + 2 + 16;
/** Room one card takes in the stack. */
const SLOT = 92;

type Point = { x: number; y: number };

const Coin = memo(({ index, plan, from, to }: { index: number; plan: CoinFlightPlan; from: SharedValue<Point>; to: Point }) => {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withDelay(
      plan.leadMs + index * plan.stepMs,
      withTiming(1, { duration: plan.flightMs, easing: Easing.linear }),
    );
    return () => cancelAnimation(progress);
    // A tip's flight is fixed when it lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => {
    const pose = coinPose(index, progress.value, from.value, to);
    // Edge-on is a sliver, never nothing, so the coin does not blink.
    const turn = Math.abs(pose.spin) < 0.08 ? 0.08 : pose.spin;
    return {
      opacity: pose.opacity,
      transform: [
        { translateX: pose.x - 10 },
        { translateY: pose.y - 10 },
        { scaleX: (turn * pose.size) / 20 },
        { scaleY: pose.size / 20 },
      ],
    };
  });
  return (
    <Animated.View renderToHardwareTextureAndroid style={[styles.coin, style]}>
      <DhbCoin size={20} label="" />
    </Animated.View>
  );
});

/** The amount, counted up for a big tip as the card settles. */
const Amount = memo(({ amount, big, still }: { amount: number; big: boolean; still: boolean }) => {
  const [shown, setShown] = useState(big && !still ? 0 : amount);
  useEffect(() => {
    if (!big || still) return;
    let frame = 0;
    const start = Date.now();
    const tick = () => {
      const u = Math.max(0, Math.min(1, (Date.now() - start - 100) / 700));
      setShown(Math.round(amount * (1 - Math.pow(1 - u, 3))));
      if (u < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [amount, big, still]);
  return (
    <Text allowFontScaling={false} numberOfLines={1} style={[styles.amount, big && styles.amountBig]}>
      {shown.toLocaleString()}
    </Text>
  );
});

/**
 * Who sent the tip: their own picture, or their letter when they have none.
 * The coin is only for a tip with no name on it.
 */
export const TipperFace = ({ item, size = 32 }: { item: TipAnimationItem; size?: number }) => {
  const place = size < 32 ? styles.markSmall : styles.mark;
  const uri = item.avatarImageUrl ? getAvatarUrl(item.avatarImageUrl, 32) : null;
  const fallbackUri = getWalletAvatarUrl(item.address, 32, item.avatarImageUrl);
  if (!uri && !tipperHasName(item.username)) return <DhbCoin size={size} label="" style={place} />;
  return <Avatar uri={uri} fallbackUri={fallbackUri} size={size} name={item.username} style={place} />;
};

const Flight = memo(({ item, slot, still, lift, height, to, showMessage }: {
  showMessage: boolean;
  item: TipAnimationItem; slot: number; still: boolean; lift: number; height: number; to: Point;
}) => {
  const { t } = useTranslation();
  const plan = coinFlightPlan(item.amount);
  const tier = tierByKey(item.tier);
  const bottom = lift + slot * SLOT;
  const shown = useSharedValue(0);
  // Until the card is measured, guess it is one line of message tall.
  const from = useSharedValue<Point>({ x: MARK_X, y: height - bottom - 74 + MARK_Y });

  useEffect(() => {
    shown.value = withSequence(
      withTiming(1, { duration: COIN_FLIGHT_ENTER_MS, easing: Easing.out(Easing.cubic) }),
      withDelay(
        Math.max(0, plan.holdMs - COIN_FLIGHT_ENTER_MS),
        withTiming(0, { duration: COIN_FLIGHT_LEAVE_MS, easing: Easing.in(Easing.cubic) }),
      ),
    );
    return () => cancelAnimation(shown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: still ? 0 : (1 - shown.value) * 14 }],
  }));
  const onCardLayout = (e: LayoutChangeEvent) => {
    from.value = { x: MARK_X, y: height - bottom - e.nativeEvent.layout.height + MARK_Y };
  };

  const name = t(`liveGift.tier.${tier.key}`, tier.name);
  const gift = tier.small ? name : `${tier.emoji} ${name}`;
  return (
    <>
      <Animated.View
        onLayout={onCardLayout}
        style={[styles.card, tier.small && styles.cardSmall, plan.big && styles.cardBig, { bottom }, cardStyle]}
      >
        <TipperFace item={item} size={tier.small ? 28 : 32} />
        <View style={styles.words}>
          {tier.small ? (
            <View style={styles.line}>
              <Text allowFontScaling={false} numberOfLines={1} style={styles.lineWho}>
                {item.username ? `${item.username} · ` : ""}{gift}
              </Text>
              <Image source={{ uri: giftPicture(tier.key) }} style={styles.lineGift} contentFit="contain" />
              <Text allowFontScaling={false} numberOfLines={1} style={styles.lineAmount}>{item.amount.toLocaleString()}</Text>
            </View>
          ) : <>
          <Text allowFontScaling={false} numberOfLines={1} style={styles.who}>
            {item.username ? `${item.username} · ` : ""}{gift}
          </Text>
          <Amount amount={item.amount} big={plan.big} still={still} />
          </>}
          {showMessage && item.message ? (
            <Text allowFontScaling={false} numberOfLines={2} style={styles.message}>{item.message}</Text>
          ) : null}
        </View>
      </Animated.View>
      {still || tier.small ? null : Array.from({ length: plan.coins }, (_, i) => (
        <Coin key={i} index={i} plan={plan} from={from} to={to} />
      ))}
    </>
  );
});

const TipCoinFlight = ({ items, lift, target, showMessage = true }: {
  showMessage?: boolean;
  items: TipAnimationItem[];
  /** How far up from the foot of the player the card sits, clear of whatever is there. */
  lift?: number;
  /** The middle of the streamer's picture, from the top-left of this layer. */
  target?: Point;
}) => {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  // Newest above an older one still on screen. A card keeps the place it
  // landed in, so one leaving never makes the other jump.
  const shown = items.slice(-2);
  const slots = useRef(new Map<string, number>());
  for (const id of Array.from(slots.current.keys())) if (!shown.some((item) => item.id === id)) slots.current.delete(id);
  for (const item of shown) {
    if (slots.current.has(item.id)) continue;
    const taken = new Set(slots.current.values());
    slots.current.set(item.id, taken.has(0) ? (taken.has(1) ? 2 : 1) : 0);
  }
  const to = target ?? { x: 34, y: insets.top + 34 };
  return (
    <View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { zIndex: 30 }]}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {size ? shown.map((item) => (
        <Flight
          showMessage={showMessage}
          key={item.id}
          item={item}
          slot={slots.current.get(item.id) ?? 0}
          still={!!reduced}
          lift={lift ?? Math.round(size.h * 0.45) + 12}
          height={size.h}
          to={to}
        />
      )) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    left: 12,
    maxWidth: 272,
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "hsla(0, 0%, 100%, 0.15)",
    backgroundColor: "hsla(240, 14%, 6%, 0.66)",
  },
  cardBig: {
    borderColor: "hsla(0, 0%, 100%, 0.78)",
    backgroundColor: "hsla(240, 14%, 6%, 0.78)",
  },
  cardSmall: { paddingVertical: 8, paddingLeft: 8 },
  markSmall: { flexShrink: 0 },
  line: { height: 28, flexDirection: "row", alignItems: "center", gap: 6 },
  lineWho: { color: "hsla(0, 0%, 100%, 1)", fontSize: 13, lineHeight: 17, fontWeight: "600", flexShrink: 1 },
  lineGift: { width: 28, height: 28 },
  lineAmount: { color: "hsla(0, 0%, 100%, 1)", fontSize: 13, lineHeight: 17, fontWeight: "800", fontVariant: ["tabular-nums"] },
  mark: { marginTop: 2, flexShrink: 0 },
  words: { marginLeft: 10, flexShrink: 1, minWidth: 0 },
  who: { color: "hsla(0, 0%, 100%, 0.75)", fontSize: 12, lineHeight: 16, fontWeight: "600" },
  amount: { color: "hsla(0, 0%, 100%, 1)", fontSize: 17, lineHeight: 22, fontWeight: "800", fontVariant: ["tabular-nums"] },
  amountBig: { fontSize: 19 },
  message: { color: "hsla(0, 0%, 100%, 0.9)", fontSize: 13, lineHeight: 17, fontWeight: "500", marginTop: 2 },
  coin: { position: "absolute", left: 0, top: 0, width: 20, height: 20, opacity: 0 },
});

export default memo(TipCoinFlight);
