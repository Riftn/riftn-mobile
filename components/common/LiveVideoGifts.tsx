/**
 * Gifts on a live's video in the feed.
 *
 * Everyone watching the live there sees the room's gifts on the picture, as
 * they would inside the live. A gift sent from that card plays here too, on
 * the video it was sent to, never over the whole app.
 *
 * The picture is small, so the sender is named in a banner along its top in
 * place of the tip card and its coins.
 */
import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { tierByKey } from "../../config/gift-tiers";
import { useUser } from "../../context/AuthContext";
import { useWebSocket } from "../../context/WebSocketContext";
import { useStreamOverlay } from "../../hooks/useStreamOverlay";
import { useTipAnimations, type GiftMeta, type TipAnimationItem } from "../../hooks/useTipAnimations";
import { coinFlightDuration } from "../../libs/coin-flight";
import { roomGiftFor } from "../../libs/live-chat-moments";
import { hidesTipMessage, playsGift, showsPaidTipsOnly } from "../../libs/live-overlay/built-in";
import { openLiveVideoStage, sentFromHere } from "../../libs/sent-gifts";
import { LivestreamEvents } from "../../services/enums/livestream.enum";
import GiftShowOverlay from "../LiveProducer/GiftShowOverlay";
import { TipperFace } from "../LiveProducer/TipCoinFlight";

type Props = {
  streamId: string;
  /** Whose live it is: a gift paid to them from this phone plays here. */
  creator?: string;
  /** The card is on screen. */
  inView: boolean;
  /** The video is on screen and playing: the room's gifts are worth listening for. */
  watching: boolean;
};

/** Most tips waiting to be paid, for a creator who only shows paid ones. */
const MAX_UNPAID = 32;

const Banner = memo(({ item }: { item: TipAnimationItem }) => {
  const { t } = useTranslation();
  const tier = tierByKey(item.tier);
  return (
    <View pointerEvents="none" style={styles.bannerRow}>
      <View style={styles.banner}>
        <TipperFace item={item} />
        <View style={styles.words}>
          <Text allowFontScaling={false} numberOfLines={1} style={styles.who}>
            {item.username ? `${item.username} · ` : ""}{t(`liveGift.tier.${tier.key}`, tier.name)}
          </Text>
          {item.message ? (
            <Text allowFontScaling={false} numberOfLines={1} style={styles.message}>{item.message}</Text>
          ) : null}
        </View>
        <Text allowFontScaling={false} numberOfLines={1} style={styles.amount}>{item.amount.toLocaleString()}</Text>
      </View>
    </View>
  );
});

const LiveVideoGifts = ({ streamId, creator, inView, watching }: Props) => {
  const user = useUser();
  const { on, emit, coreConnected, connectionEpoch } = useWebSocket();
  const { items, enqueueFromGift } = useTipAnimations({ maxConcurrent: 2, durationMs: coinFlightDuration });
  // The creator's own alert decides what the room's gifts do here, as inside the live.
  const { data: overlay } = useStreamOverlay(streamId, watching);
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;

  // The sender's own gift always plays: with nothing on screen a paid gift reads as broken.
  // Its layer comes up as the tip sheet opens, so the gift is not kept waiting for it.
  const [warm, setWarm] = useState(false);
  const me = useRef(user);
  me.current = user;
  const inViewRef = useRef(inView);
  inViewRef.current = inView;
  useEffect(() => openLiveVideoStage(creator, {
    shown: () => inViewRef.current,
    warm: () => setWarm(true),
    play: ({ amount, message, selectedTier }) => {
      const sender = me.current;
      enqueueFromGift({
        amount,
        selectedTier,
        message,
        username: sender?.displayName || sender?.username || undefined,
        avatarImageUrl: sender?.avatarImageUrl || undefined,
        address: sender?.walletAddress || sender?.address || undefined,
      });
    },
  }), [creator, enqueueFromGift]);

  const play = useCallback((gift: GiftMeta & { amount: number }) => {
    const current = overlayRef.current;
    if (!playsGift(current, gift.amount)) return;
    enqueueFromGift(hidesTipMessage(current) ? { ...gift, message: undefined } : gift);
  }, [enqueueFromGift]);

  const unpaid = useRef(new Map<string, GiftMeta & { amount: number }>());
  useEffect(() => {
    if (!watching || !streamId) return;
    const offGift = on(LivestreamEvents.TipStreamer, (payload: any) => {
      // This phone's own gift is already playing: the room's copy of it is not a second one.
      const heard = roomGiftFor(payload, streamId, sentFromHere);
      if (!heard) return;
      const { receipt, gift } = heard;
      if (receipt && showsPaidTipsOnly(overlayRef.current)) {
        unpaid.current.set(receipt, gift);
        if (unpaid.current.size > MAX_UNPAID) unpaid.current.delete(unpaid.current.keys().next().value as string);
        return;
      }
      play(gift);
    });
    const offPaid = on(LivestreamEvents.TipConfirmed, (payload: any) => {
      if (payload?.streamId && String(payload.streamId) !== String(streamId)) return;
      if (!(Number(payload?.paidAmount) > 0)) return;
      const receipt = String(payload?.transactionHash || "").toLowerCase();
      const held = unpaid.current.get(receipt);
      if (!held) return;
      unpaid.current.delete(receipt);
      // The paid amount, not the claim, and the gift that amount buys.
      play({ ...held, amount: Number(payload.paidAmount), selectedTier: Number(payload.paidAmount) === 1500 && held.selectedTier === "AppleSauce" ? "AppleSauce" : undefined });
    });
    if (coreConnected) emit(LivestreamEvents.JoinRoom, { streamId });
    return () => { offGift(); offPaid(); };
  }, [watching, streamId, coreConnected, connectionEpoch, on, emit, play]);

  // A live's card in the feed plays without sound, so the room's gifts do too. The one just sent from it is heard.
  const ownGiftVolume = useCallback((item: TipAnimationItem) => {
    const mine = me.current?.walletAddress || me.current?.address;
    return mine && item.address?.toLowerCase() === String(mine).toLowerCase() ? 1 : 0;
  }, []);

  const shown = items[0];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <GiftShowOverlay items={items} warm={warm} sound={ownGiftVolume} />
      {shown ? <Banner key={shown.id} item={shown} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  bannerRow: { position: "absolute", left: 12, right: 12, top: 36, alignItems: "center" },
  banner: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "hsla(0, 0%, 100%, 0.15)",
    backgroundColor: "hsla(240, 14%, 6%, 0.66)",
  },
  words: { marginLeft: 10, flexShrink: 1, minWidth: 0 },
  who: { color: "hsla(0, 0%, 100%, 0.9)", fontSize: 14, lineHeight: 18, fontWeight: "600" },
  message: { color: "hsla(0, 0%, 100%, 0.9)", fontSize: 13, lineHeight: 16, fontWeight: "500" },
  amount: { color: "hsla(0, 0%, 100%, 1)", fontSize: 15, lineHeight: 18, fontWeight: "800", fontVariant: ["tabular-nums"], marginLeft: 10, flexShrink: 0 },
});

export default memo(LiveVideoGifts);
