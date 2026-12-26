/**
 * The creator's pet in the corner of their live, the app side of web's
 * StreamPetCorner. Everyone watching sees it; a tap opens a small card where
 * a viewer can buy it a snack with the channel points they earned on this
 * channel. When anyone feeds it, it hops and a line rises saying who did.
 * Hold it to drag it anywhere over the video; a hard flick throws it off the
 * screen, where it stays gone for this viewer until they open the live again.
 */
import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Motion, { Easing as MotionEasing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toastError, toastSuccess } from "../../libs";
import { formatCount } from "../../libs/format-count";
import { getMyStreamPoints } from "../../services/live-rewards.service";
import {
  feedErrorKey,
  feederName,
  feedStreamPet,
  getStreamPet,
  parseFeeder,
  parsePet,
  petMoodKey,
  type StreamPetState,
} from "../../services/stream-pet.service";
import { PointsIcon } from "../LiveViewer/PointsIcon";
import PetSprite from "./PetSprite";

const SIZE = 64;
const HOLD_MS = 320;
/** Release speed (points per second) that counts as a throw; web uses the same 1.1 px/ms. */
const FLING_SPEED = 1100;
const FLING_MS = 650;

function clamp(value: number, max: number) {
  "worklet";
  return Math.max(0, Math.min(value, max));
}

type SocketOn = (event: any, handler: (data: any) => void) => (() => void) | void;

interface Props {
  streamId: string;
  socketOn: SocketOn;
  own?: boolean;
  signedIn?: boolean;
  onSignIn?: () => void;
  /** Screenshots show the card already open. */
  initiallyOpen?: boolean;
}

export default function StreamPetCorner({ streamId, socketOn, own = false, signedIn = false, onSignIn, initiallyOpen = false }: Props) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const key = ["stream-pet", streamId, signedIn];
  const { data } = useQuery({ queryKey: key, queryFn: () => getStreamPet(streamId, signedIn), staleTime: 60_000, refetchInterval: 5 * 60_000, retry: false });
  const pet = data?.pet ?? null;
  const free = !!data?.freeSnack;
  const [open, setOpen] = useState(initiallyOpen);
  const [chomp, setChomp] = useState(0);
  const [fedLine, setFedLine] = useState<string | null>(null);
  const rise = useRef(new Animated.Value(0)).current;
  const panel = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const off = socketOn("stream.pet", (data: any) => {
      if (String(data?.streamId ?? "") !== streamId) return;
      const next = parsePet(data?.pet);
      qc.setQueryData<StreamPetState>(key, (prev) => ({ pet: next, freeSnack: !!prev?.freeSnack }));
      if (data?.fed?.by) {
        setChomp((n) => n + 1);
        setFedLine(t("streamPet.fedBy", { name: feederName(parseFeeder(data.fed.by)), pet: next?.name ?? "" }));
        rise.setValue(0);
        Animated.timing(rise, { toValue: 1, duration: 2600, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
          if (finished) setFedLine(null);
        });
      }
    });
    return () => {
      if (typeof off === "function") off();
    };
  }, [streamId, signedIn, socketOn]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    Animated.timing(panel, { toValue: open ? 1 : 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [open, panel]);

  const canFeed = !!pet && pet.feeding.enabled && !own;
  const points = useQuery({
    queryKey: ["live-points", streamId],
    queryFn: () => getMyStreamPoints(streamId),
    enabled: open && canFeed && signedIn,
    staleTime: 15_000,
    retry: false,
  });
  const feed = useMutation({
    mutationFn: () => feedStreamPet(streamId),
    onSuccess: (res) => {
      qc.setQueryData<StreamPetState>(key, (prev) => ({ pet: res.pet ?? prev?.pet ?? null, freeSnack: false }));
      void qc.invalidateQueries({ queryKey: ["live-points", streamId] });
      toastSuccess(t("streamPet.fed", { pet: pet?.name ?? "" }));
    },
    onError: (err) => toastError(null, t(feedErrorKey(err))),
  });

  // Fractions keep a dropped pet inside the available space as the composer resizes.
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [cardHeight, setCardHeight] = useState(0);
  const maxX = Math.max(0, area.width - SIZE);
  const maxY = Math.max(0, area.height - SIZE);
  const x = useSharedValue(1);
  const y = useSharedValue(1);
  const start = useSharedValue({ x: 0, y: 0 });
  const scale = useSharedValue(1);
  const throwX = useSharedValue(0);
  const throwY = useSharedValue(0);
  const spin = useSharedValue(0);
  const fade = useSharedValue(1);
  const [gone, setGone] = useState(false);
  const far = Math.max(area.width, area.height, 400) * 2;
  const drag = Gesture.Pan().maxPointers(1).activateAfterLongPress(HOLD_MS)
    .onStart(() => {
      start.value = { x: x.value * maxX, y: y.value * maxY };
      scale.value = withTiming(1.08, { duration: 100 });
      runOnJS(setOpen)(false);
    })
    .onUpdate((event) => {
      if (maxX) x.value = clamp(start.value.x + event.translationX, maxX) / maxX;
      if (maxY) y.value = clamp(start.value.y + event.translationY, maxY) / maxY;
    })
    .onEnd((event) => {
      const speed = Math.hypot(event.velocityX, event.velocityY);
      if (speed < FLING_SPEED) return;
      // Carry on in the throw's direction, spinning, until it is off the screen.
      const timing = { duration: FLING_MS, easing: MotionEasing.out(MotionEasing.quad) };
      throwX.value = withTiming((event.velocityX / speed) * far, timing);
      throwY.value = withTiming((event.velocityY / speed) * far, timing);
      spin.value = withTiming(event.velocityX >= 0 ? 540 : -540, timing);
      fade.value = withTiming(0, { duration: FLING_MS }, (finished) => {
        if (finished) runOnJS(setGone)(true);
      });
    })
    .onFinalize(() => {
      scale.value = withTiming(1, { duration: 120 });
    });
  const petStyle = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [
      { translateX: x.value * maxX + throwX.value },
      { translateY: y.value * maxY + throwY.value },
      { rotate: `${spin.value}deg` },
      { scale: scale.value },
    ],
  }));
  const cardWidth = Math.min(220, area.width);
  const cardStyle = useAnimatedStyle(() => {
    const top = y.value * maxY;
    const below = maxY - top;
    const showAbove = top >= below;
    return {
      left: clamp(x.value * maxX + SIZE - cardWidth, area.width - cardWidth),
      maxHeight: Math.max(0, Math.max(top, below) - 8),
      top: showAbove ? Math.max(0, top - cardHeight - 8) : top + SIZE + 8,
    };
  });

  if (!pet || gone) return null;
  const mood = petMoodKey(pet, own);
  const balance = points.data?.balance ?? null;
  const short = !free && balance != null && balance < pet.feeding.cost;
  const disabled = feed.isPending || short;

  return (
    <View pointerEvents="box-none" className="dark-surface" style={StyleSheet.absoluteFill} testID="stream-pet-corner"
      onLayout={({ nativeEvent: { layout } }) => setArea({ width: layout.width, height: layout.height })}>
      {area.width >= SIZE && area.height >= SIZE ? (
        <>
          {open ? (
            <Motion.View
              onLayout={({ nativeEvent }) => setCardHeight(nativeEvent.layout.height)}
              style={[{ position: "absolute", width: cardWidth, zIndex: 1 }, cardStyle]}>
              <ScrollView keyboardShouldPersistTaps="handled">
                <Animated.View
                  style={{
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.15)",
                    backgroundColor: "rgba(0,0,0,0.62)",
                    padding: 12,
                    opacity: panel,
                    transform: [{ translateY: panel.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }, { scale: panel.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text numberOfLines={1} style={{ flex: 1, color: "#fff", fontSize: 14, fontWeight: "600" }}>{pet.name}</Text>
                    <View style={{ borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "rgba(255,255,255,0.1)", paddingHorizontal: 8, paddingVertical: 2 }}>
                      <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 10 }}>{t(`streamPet.stage.${pet.stage}`)}</Text>
                    </View>
                  </View>
                  <Text style={{ marginTop: 4, color: "rgba(255,255,255,0.7)", fontSize: 12, lineHeight: 16 }}>{t(mood.key, { hours: mood.hours })}</Text>
                  <View style={{ marginTop: 8, height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.12)" }}>
                    <View style={{ height: "100%", borderRadius: 3, backgroundColor: "rgba(255,255,255,0.85)", width: `${Math.round(pet.progress * 100)}%` }} />
                  </View>
                  {canFeed ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        disabled={signedIn && disabled}
                        onPress={() => (signedIn ? feed.mutate() : onSignIn?.())}
                        style={({ pressed }) => ({ marginTop: 12, opacity: signedIn && disabled ? 0.5 : pressed ? 0.8 : 1 })}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.2)", backgroundColor: "rgba(255,255,255,0.15)", paddingVertical: 9 }}>
                          <Text style={{ color: "#fff", fontSize: 12, fontWeight: "600" }}>{t("streamPet.feed")}</Text>
                          {free ? null : <PointsIcon size={12} color="rgba(255,255,255,0.8)" />}
                          <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 12 }}>{free ? t("streamPet.free") : formatCount(pet.feeding.cost)}</Text>
                        </View>
                      </Pressable>
                      <Text style={{ marginTop: 6, textAlign: "center", color: "rgba(255,255,255,0.55)", fontSize: 10 }}>
                        {!signedIn ? t("streamPet.signIn") : free ? t("streamPet.freeHint") : balance == null ? t("streamPet.pointsHint") : t("streamPet.balance", { formatted: formatCount(balance) })}
                      </Text>
                    </>
                  ) : null}
                </Animated.View>
              </ScrollView>
            </Motion.View>
          ) : null}
          <GestureDetector gesture={drag}>
            <Motion.View style={[{ position: "absolute", left: 0, top: 0, width: SIZE, height: SIZE }, petStyle]}>
              {fedLine ? (
                <Animated.View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    bottom: "100%",
                    right: 0,
                    marginBottom: 4,
                    opacity: rise.interpolate({ inputRange: [0, 0.12, 0.8, 1], outputRange: [0, 1, 1, 0] }),
                    transform: [{ translateY: rise.interpolate({ inputRange: [0, 0.12, 1], outputRange: [6, 0, -14] }) }],
                  }}
                >
                  <View style={{ borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 10, paddingVertical: 4 }}>
                    <Text numberOfLines={1} style={{ color: "#fff", fontSize: 11, fontWeight: "500" }}>{fedLine}</Text>
                  </View>
                </Animated.View>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("streamPet.open", { pet: pet.name })}
                delayLongPress={HOLD_MS}
                onLongPress={() => setOpen(false)}
                onPress={() => setOpen((v) => !v)}
                style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }] })}
              >
                <View style={{ width: SIZE, height: SIZE, alignItems: "center", justifyContent: "flex-end" }}>
                  <PetSprite color={pet.color} stage={pet.stage} mood={pet.mood} size={SIZE} chomp={chomp} />
                </View>
              </Pressable>
            </Motion.View>
          </GestureDetector>
        </>
      ) : null}
    </View>
  );
}
