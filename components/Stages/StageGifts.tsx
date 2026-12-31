/**
 * Tips to a stage's host, played over the stage for everyone in it, the way a
 * live plays its gifts. The server sends them once they are paid.
 */
import React, { memo, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useWebSocket } from "../../context/WebSocketContext";
import { useTipAnimations } from "../../hooks/useTipAnimations";
import { coinFlightDuration } from "../../libs/coin-flight";
import { roomGiftFor } from "../../libs/live-chat-moments";
import { LivestreamEvents } from "../../services/enums/livestream.enum";
import { GiftShowOverlay } from "../LiveProducer/GiftShowOverlay";
import TipCoinFlight from "../LiveProducer/TipCoinFlight";

/** Tips already played, so a retried one is not shown twice. */
const REMEMBERED = 128;
const notMine = () => false;
/** Quieter than a live: people are talking. */
const volume = () => 0.5;

const StageGifts = ({ stageId, host }: { stageId: string; host?: string | null }) => {
  const { on, emit, coreConnected, connectionEpoch } = useWebSocket();
  const insets = useSafeAreaInsets();
  const { items, enqueueFromGift } = useTipAnimations({ maxConcurrent: 2, durationMs: coinFlightDuration });
  // The layer is a page of its own, so it only comes up with the first gift.
  const [showing, setShowing] = useState(false);
  const seen = useRef(new Set<string>());

  useEffect(() => {
    const room = `stage-${stageId}`;
    const off = on(LivestreamEvents.TipStreamer, (payload: any) => {
      const heard = roomGiftFor(payload, room, notMine);
      if (!heard) return;
      // The tipper names the stage, so a tip to anyone but its host is not a gift here.
      if (String(payload?.gift?.meta?.recipient || "").toLowerCase() !== String(host || "").toLowerCase()) return;
      if (heard.receipt) {
        if (seen.current.has(heard.receipt)) return;
        seen.current.add(heard.receipt);
        if (seen.current.size > REMEMBERED) seen.current.delete(seen.current.values().next().value as string);
      }
      setShowing(true);
      enqueueFromGift(heard.gift);
    });
    if (coreConnected) emit(LivestreamEvents.JoinRoom, { streamId: room });
    return off;
  }, [stageId, host, coreConnected, connectionEpoch, on, emit, enqueueFromGift]);

  if (!showing && !items.length) return null;
  return (
    <View pointerEvents="none" style={styles.layer}>
      <GiftShowOverlay items={items} warm sound={volume} />
      <TipCoinFlight items={items} lift={insets.bottom + 88} />
    </View>
  );
};

const styles = StyleSheet.create({ layer: { ...StyleSheet.absoluteFillObject, zIndex: 30, elevation: 30 } });

export default memo(StageGifts);
