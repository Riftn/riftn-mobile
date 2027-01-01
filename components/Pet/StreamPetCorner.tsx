/**
 * The creator's pet in the corner of their live, the app side of web's
 * StreamPetCorner. Everyone watching sees it wander out into the picture and
 * back; a tap calls it home and opens a small card where a viewer can buy it a
 * snack with the channel points they earned on this channel, and see who fed it
 * most today. When anyone feeds it or it grows up, it plays the moment and a
 * line rises saying what happened (see PetOnAir). Hold it to drag it anywhere
 * over the video; a hard flick throws it off the screen, where it stays gone
 * for this viewer until they open the live again.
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
  parsePetUpdate,
  petMoodKey,
  PET_STAGES,
  type StreamPetState,
} from "../../services/stream-pet.service";
import { PointsIcon } from "../LiveViewer/PointsIcon";
import { useUser } from "../../context/AuthContext";
import Avatar from "../common/Avatar";
import { getAvatarUrl } from "../../libs/misc";
import PetOnAir from "./PetOnAir";
import { petCardSpot } from "./pet-card-spot";
import { petOnAir, usePetMoments } from "./pet-moments";
import { petLiveScale, petLiveSize, usePetWalk } from "./use-pet-walk";

/** The smallest finger-sized spot to hold and tap. */
const TOUCH = 44;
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
  const user = useUser() as any;
  const key = ["stream-pet", streamId, signedIn];
  const { data } = useQuery({ queryKey: key, queryFn: () => getStreamPet(streamId, signedIn), staleTime: 60_000, refetchInterval: 5 * 60_000, retry: false,
    // Entering a live signs the viewer in a moment later: the pet stays up through
    // that second answer instead of vanishing and starting its walk over.
    placeholderData: (previous, last) => (last?.queryKey[1] === streamId ? previous : undefined) });
  const pet = data?.pet ?? null;
  const free = !!data?.freeSnack;
  const [open, setOpen] = useState(initiallyOpen);
  const top = data?.topToday ?? [];
  const { queue, push } = usePetMoments();
  const panel = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const off = socketOn("stream.pet", (data: any) => {
      if (String(data?.streamId ?? "") !== streamId) return;
      const update = parsePetUpdate(data);
      qc.setQueryData<StreamPetState>(key, (prev) => ({ pet: update.pet, freeSnack: !!prev?.freeSnack, topToday: update.topToday ?? prev?.topToday ?? [] }));
      if (update.pet) push(update);
    });
    return () => {
      if (typeof off === "function") off();
    };
  }, [streamId, signedIn, socketOn, push]); // eslint-disable-line react-hooks/exhaustive-deps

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
      qc.setQueryData<StreamPetState>(key, (prev) => ({ pet: res.pet ?? prev?.pet ?? null, freeSnack: false, topToday: prev?.topToday ?? [] }));
      void qc.invalidateQueries({ queryKey: ["live-points", streamId] });
      toastSuccess(t("streamPet.fed", { pet: pet?.name ?? "" }));
    },
    onError: (err) => toastError(null, t(feedErrorKey(err))),
  });

  // Fractions keep a dropped pet inside the available space as the composer resizes.
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [cardHeight, setCardHeight] = useState(0);
  const shown = pet ? petOnAir(pet, queue) : null;
  const stage = shown ? PET_STAGES.indexOf(shown.stage) : 0;
  const petScale = petLiveScale(area.width, area.height);
  const size = Math.max(TOUCH, petLiveSize(stage, petScale));
  const maxX = Math.max(0, area.width - size);
  const maxY = Math.max(0, area.height - size);
  const x = useSharedValue(1);
  const y = useSharedValue(1);
  const { pose, grab, release } = usePetWalk({
    look: pet?.look ?? "halo",
    stage,
    asleep: shown?.mood === "asleep",
    hold: open || queue.length > 0,
    room: () => {
      "worklet";
      return { left: x.value * maxX, right: (1 - x.value) * maxX, up: y.value * maxY };
    },
  });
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
      // Caught on its walk: the spot it stands on is its home from here.
      const at = grab();
      start.value = { x: x.value * maxX + at.x, y: y.value * maxY + at.y };
      if (maxX) x.value = clamp(start.value.x, maxX) / maxX;
      if (maxY) y.value = clamp(start.value.y, maxY) / maxY;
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
      release();
      scale.value = withTiming(1, { duration: 120 });
    });
  const petStyle = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [
      { translateX: x.value * maxX + pose.value.x + throwX.value },
      { translateY: y.value * maxY + pose.value.y + throwY.value },
      { rotate: `${spin.value}deg` },
      { scale: scale.value },
    ],
  }));
  const cardStyle = useAnimatedStyle(() => petCardSpot(area, { x: x.value * maxX, y: y.value * maxY, size }, cardHeight));

  if (!pet || gone) return null;
  const mood = petMoodKey(pet, own);
  const balance = points.data?.balance ?? null;
  const short = !free && balance != null && balance < pet.feeding.cost;
  const disabled = feed.isPending || short;

  return (
    <View pointerEvents="box-none" className="dark-surface" style={StyleSheet.absoluteFill} testID="stream-pet-corner"
      onLayout={({ nativeEvent: { layout } }) => setArea({ width: layout.width, height: layout.height })}>
      {area.width >= size && area.height >= size ? (
        <>
          {open ? (
            <Motion.View style={[{ position: "absolute", zIndex: 1 }, cardStyle]}>
              <Animated.View
                style={{
                  flexShrink: 1,
                  overflow: "hidden",
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.15)",
                  backgroundColor: "rgba(0,0,0,0.62)",
                  opacity: panel,
                  transform: [{ translateY: panel.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }, { scale: panel.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
                }}
              >
                <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 12 }} onContentSizeChange={(_, height) => setCardHeight(height + 2)}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text numberOfLines={1} style={{ flex: 1, color: "#fff", fontSize: 14, fontWeight: "600" }}>{pet.name}</Text>
                    <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 12 }}>{t(`streamPet.stage.${pet.stage}`)}</Text>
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
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 38, borderRadius: 10, backgroundColor: "hsl(0,0%,100%)" }}>
                          <Text style={{ color: "hsl(0,0%,0%)", fontSize: 14, fontWeight: "600" }}>{t("streamPet.feed")}</Text>
                          {free ? null : <PointsIcon size={12} color="hsla(0,0%,0%,0.7)" />}
                          <Text style={{ color: "hsla(0,0%,0%,0.7)", fontSize: 13 }}>{free ? t("streamPet.free") : formatCount(pet.feeding.cost)}</Text>
                        </View>
                      </Pressable>
                      {signedIn && free ? null : <Text style={{ marginTop: 6, textAlign: "center", color: "rgba(255,255,255,0.7)", fontSize: 11 }}>
                        {!signedIn ? t("streamPet.signIn") : balance == null ? t("streamPet.pointsHint") : t("streamPet.balance", { formatted: formatCount(balance) })}
                      </Text>}
                    </>
                  ) : null}
                  {top.length ? (
                    <View testID="stream-pet-top" style={{ marginTop: 12, paddingTop: 10, gap: 6, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.1)" }}>
                      <Text style={{ color: "rgba(255,255,255,0.55)", fontSize: 10 }}>{t("streamPet.topToday")}</Text>
                      {top.map((f) => (
                        <View key={f.address} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                          <Avatar uri={getAvatarUrl(f.avatarImageUrl, 20)} size={20} name={feederName(f)} />
                          <Text numberOfLines={1} style={{ flex: 1, color: "#fff", fontSize: 12 }}>{feederName(f)}</Text>
                          <Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 12 }}>{t("streamPet.snacks", { count: f.snacks ?? 0, formatted: formatCount(f.snacks ?? 0) })}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </ScrollView>
              </Animated.View>
            </Motion.View>
          ) : null}
          <GestureDetector gesture={drag}>
            <Motion.View style={[{ position: "absolute", left: 0, top: 0, width: size, height: size }, petStyle]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("streamPet.open", { pet: pet.name })}
                delayLongPress={HOLD_MS}
                onLongPress={() => setOpen(false)}
                onPress={() => setOpen((v) => !v)}
                style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }] })}
              >
                <View style={{ width: size, height: size, alignItems: "center", justifyContent: "flex-end" }}>
                  <PetOnAir pet={pet} queue={queue} scale={petScale} me={user?.walletAddress || user?.address} pose={pose} />
                </View>
              </Pressable>
            </Motion.View>
          </GestureDetector>
        </>
      ) : null}
    </View>
  );
}
