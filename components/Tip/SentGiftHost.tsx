/**
 * The gift a sender just paid for, played over the whole app. For a tip sent
 * from somewhere the live's own player is not: a card in the feed, or Stories.
 * Stories mounts its own, since iOS shows that page above the app's root.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUser } from "../../context/AuthContext";
import { useTipAnimations } from "../../hooks/useTipAnimations";
import { coinFlightDuration } from "../../libs/coin-flight";
import { onSentGift, onSentGiftComing } from "../../libs/sent-gifts";
import { GiftShowOverlay } from "../LiveProducer/GiftShowOverlay";
import TipCoinFlight from "../LiveProducer/TipCoinFlight";

/** The layer goes away by itself if its page never reports back. */
const LONGEST_MS = 20_000;

export function SentGiftHost() {
  const user = useUser();
  const insets = useSafeAreaInsets();
  const { items, enqueueFromGift } = useTipAnimations({ maxConcurrent: 2, durationMs: coinFlightDuration });
  const [showing, setShowing] = useState(0);

  // The stage keeps its place in the pile whatever the account does.
  const me = useRef(user);
  me.current = user;
  useEffect(() => onSentGift(({ amount, message, selectedTier }) => {
    const user = me.current;
    enqueueFromGift({
      amount,
      selectedTier,
      message,
      username: user?.displayName || user?.username || undefined,
      avatarImageUrl: user?.avatarImageUrl || undefined,
      address: user?.walletAddress || user?.address || undefined,
    });
    setShowing((n) => n + 1);
  }), [enqueueFromGift]);

  // A live's tip sheet opened: bring the stage up now, so the gift is not kept waiting for it.
  useEffect(() => onSentGiftComing(() => setShowing((n) => n + 1)), []);

  useEffect(() => {
    if (!showing) return;
    const timer = setTimeout(() => setShowing(0), LONGEST_MS);
    return () => clearTimeout(timer);
  }, [showing]);
  const done = useCallback(() => setShowing(0), []);

  if (!showing && !items.length) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.stage]}>
      <GiftShowOverlay items={items} onIdle={done} warm sound={fullVolume} />
      <TipCoinFlight items={items} lift={insets.bottom + 88} />
    </View>
  );
}

/** Your own gift, sent with a tap a moment ago. */
const fullVolume = () => 1;

const styles = StyleSheet.create({ stage: { zIndex: 10000, elevation: 10000 } });

export default SentGiftHost;
