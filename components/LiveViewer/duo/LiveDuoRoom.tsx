/**
 * Two lives at once.
 *
 * One tap on a live moves the sound and the chat to it. Two taps put it on the
 * whole screen, two more bring both back. Both chats stay open behind their
 * tabs, and both streamers count this viewer. The web app has the same room in
 * `src/components/app/live/duo/LiveDuo.tsx`.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Keyboard, Platform, StatusBar, StyleSheet, View, useWindowDimensions } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import * as ScreenOrientation from "expo-screen-orientation";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { GlowTabs } from "../../ui/GlowTabs";
import LiveDuoChat from "./LiveDuoChat";
import LiveDuoTile from "./LiveDuoTile";
import { useWebSocket } from "../../../context/WebSocketContext";
import { useReactions } from "../../../hooks/useReactions";
import { usePersonName } from "../../../hooks/usePersonName";
import { toastSuccess } from "../../../libs";
import { releaseAudioFocus, requestAudioFocus } from "../../../libs/audioFocus";
import { releaseFeedVideoFocus, requestFeedVideoFocus } from "../../../libs/feedVideoFocus";
import { useKeepScreenOn } from "../../../libs/keepAwake";
import { KeepDarkScope } from "../../../libs/jsx/tone";
import { liveHost } from "../../../libs/live-duo";
import { duoLayout, soloBox } from "../../../libs/live-duo-layout";
import { liveFrameSize } from "../../../libs/live-frame-size";
import { closeLiveMini } from "../../../libs/live-mini";
import { prefetchLiveStream } from "../../../libs/live-stream-prefetch";
import { holdStreamSeat } from "../../../libs/stream-presence";
import type { LiveStreamEntity } from "../../../services/live.service";

const DOUBLE_TAP_MS = 320;
/** How long the buttons stay over a full screen live nobody touches. */
const QUIET_MS = 2600;
/** The picture that stays is in place before its own page takes over. */
const LEAVE_MS = 300;
const TABS_HEIGHT = 40;
/** The iPhone back swipe, as on the live's own page. */
const EDGE = { width: 28, claim: 16, close: 70 };
/** Screens narrower than this turn sideways for a full screen wide picture. */
const PHONE_WIDTH = 600;

/** The shape last seen, else the one the stream says it has. */
function shapeOf(stream: LiveStreamEntity): number {
  const size = liveFrameSize(stream._id, stream, { width: 0, height: 0 });
  return size.height > 0 ? size.width / size.height : 16 / 9;
}

type Side = 0 | 1;
const other = (side: Side): Side => (side === 0 ? 1 : 0);

export default function LiveDuoRoom({ main, partner, onClose }: {
  main: LiveStreamEntity;
  partner: LiveStreamEntity;
  /** Back to one live: `kept` is the one that carries on. */
  onClose: (kept: LiveStreamEntity) => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const streams = [main, partner] as const;
  const flows = [useReactions().flow, useReactions().flow] as const;
  const hosts = [liveHost(main), liveHost(partner)];
  const names = [
    usePersonName(main.address, { displayName: hosts[0]?.displayName, username: hosts[0]?.username }),
    usePersonName(partner.address, { displayName: hosts[1]?.displayName, username: hosts[1]?.username }),
  ];

  const [heard, setHeard] = useState<Side>(0);
  const [soundOn, setSoundOn] = useState(true);
  const [solo, setSolo] = useState<Side | null>(null);
  const [leaving, setLeaving] = useState<Side | null>(null);
  useKeepScreenOn(focused, "live-duo");

  /* Sound: one of the two, or neither. The room holds it as one player. */
  // The page that takes over asks for the sound too: that is not a reason to go quiet.
  const hush = useCallback(() => { if (!leaveTimer.current) setSoundOn(false); }, []);
  useEffect(() => {
    if (!focused) return;
    closeLiveMini();
    requestFeedVideoFocus(hush);
    return () => releaseFeedVideoFocus(hush);
  }, [focused, hush]);
  useEffect(() => {
    if (!focused || !soundOn) return;
    requestAudioFocus(hush);
    return () => releaseAudioFocus(hush);
  }, [focused, soundOn, hush]);
  const listen = useCallback((side: Side, on: boolean) => { setHeard(side); setSoundOn(on); }, []);

  /* The room and where everything sits in it. */
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [size, setSize] = useState(() => ({ w: windowWidth, h: windowHeight }));
  const [keys, setKeys] = useState(0);
  // Android can shrink the room for the keyboard by itself: never count it twice.
  const tallest = useRef({ w: 0, h: 0 });
  const onLayout = useCallback((w: number, h: number) => {
    if (tallest.current.w !== w || h > tallest.current.h) tallest.current = { w, h };
    setSize((now) => (now.w === w && now.h === h ? now : { w, h }));
  }, []);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (event) => setKeys(event.endCoordinates?.height ?? 0));
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setKeys(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const covered = Math.max(0, keys - Math.max(0, tallest.current.h - size.h));
  const [ratios, setRatios] = useState<[number, number]>(() => [
    shapeOf(main),
    shapeOf(partner),
  ]);
  const reshape = useCallback((side: Side, ratio: number) => {
    setRatios((now) => (Math.abs(now[side] - ratio) < 0.01 ? now : side === 0 ? [ratio, now[1]] : [now[0], ratio]));
  }, []);
  const room = useMemo(
    () => duoLayout(size.w, size.h, ratios[0], ratios[1], { top: insets.top, bottom: insets.bottom }, covered),
    [size, ratios, insets.top, insets.bottom, covered],
  );

  /* Full screen. A wide picture turns the phone sideways. */
  const turns = Math.min(size.w, size.h) < PHONE_WIDTH;
  const enterSolo = (side: Side) => {
    Keyboard.dismiss();
    setSolo(side);
    if (turns && ratios[side] > 1) ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
  };
  const leaveSolo = useCallback(() => {
    setSolo(null);
    if (turns) ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
  }, [turns]);
  useEffect(() => { StatusBar.setHidden(solo !== null, "fade"); }, [solo]);
  useEffect(() => () => {
    StatusBar.setHidden(false, "fade");
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
  }, []);
  const [quiet, setQuiet] = useState(false);
  const quietTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wake = useCallback(() => {
    setQuiet(false);
    if (quietTimer.current) clearTimeout(quietTimer.current);
    quietTimer.current = setTimeout(() => setQuiet(true), QUIET_MS);
  }, []);
  useEffect(() => {
    if (solo === null) { setQuiet(false); return; }
    wake();
    return () => { if (quietTimer.current) clearTimeout(quietTimer.current); };
  }, [solo, wake]);

  const lastTap = useRef<{ side: Side; at: number } | null>(null);
  const tap = (side: Side) => {
    // While typing a tap on the picture only puts the keys away.
    if (Keyboard.isVisible()) { Keyboard.dismiss(); return; }
    const now = Date.now();
    const twice = lastTap.current?.side === side && now - lastTap.current.at < DOUBLE_TAP_MS;
    lastTap.current = twice ? null : { side, at: now };
    if (twice) { if (solo === null) enterSolo(side); else leaveSolo(); return; }
    if (solo !== null) wake();
    else if (side !== heard || !soundOn) listen(side, true);
  };

  /* Back to one live: it glides to where its own page draws it, and that page takes over. */
  const { emitAuthed, isCoreConnected, connectionEpoch } = useWebSocket();
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (leaveTimer.current) clearTimeout(leaveTimer.current); }, []);
  const close = useCallback((side: Side) => {
    if (leaveTimer.current) return;
    Keyboard.dismiss();
    if (solo !== null) leaveSolo();
    setLeaving(side);
    setHeard(other(side));
    const kept = side === 0 ? partner : main;
    prefetchLiveStream(kept._id as string);
    leaveTimer.current = setTimeout(() => {
      holdStreamSeat(emitAuthed, isCoreConnected, connectionEpoch, kept._id);
      onClose(kept);
    }, LEAVE_MS);
  }, [solo, leaveSolo, onClose, main, partner, emitAuthed, isCoreConnected, connectionEpoch]);
  const ended = useCallback((side: Side) => {
    toastSuccess(t("liveViewer.streamHasEnded"));
    close(side);
  }, [close, t]);
  const back = useCallback(() => { if (solo !== null) leaveSolo(); else close(1); }, [solo, leaveSolo, close]);
  useEffect(() => {
    if (!focused) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; });
    return () => sub.remove();
  }, [focused, back]);
  const edgeBack = useMemo(() => Gesture.Pan().enabled(Platform.OS === "ios").maxPointers(1)
    .hitSlop({ left: 0, width: EDGE.width })
    .activeOffsetX(EDGE.claim)
    .failOffsetY([-EDGE.claim * 2, EDGE.claim * 2])
    .onEnd((e, success) => {
      "worklet";
      if (success && (e.translationX > EDGE.close || e.velocityX > 600)) runOnJS(back)();
    }), [back]);

  const under = useSharedValue(0);
  useEffect(() => {
    under.value = withTiming(solo === null && leaving === null ? 1 : 0, { duration: reduceMotion ? 0 : 200, easing: Easing.bezier(0.45, 0, 0.1, 1) });
  }, [solo, leaving, reduceMotion, under]);
  const underStyle = useAnimatedStyle(() => ({ opacity: under.value }));
  const chatBox = { x: room.chat.x, y: room.chat.y + TABS_HEIGHT, w: room.chat.w, h: Math.max(0, room.chat.h - TABS_HEIGHT) };

  return (
    <GestureDetector gesture={edgeBack}>
      <View testID="live-duo" collapsable={false} style={styles.room} onLayout={({ nativeEvent: { layout } }) => onLayout(layout.width, layout.height)}>
        <Animated.View pointerEvents={solo === null ? "box-none" : "none"} style={[StyleSheet.absoluteFill, underStyle]}
          accessibilityElementsHidden={solo !== null} importantForAccessibility={solo === null ? "auto" : "no-hide-descendants"}>
          <View pointerEvents="box-none" style={[styles.tabs, { left: room.chat.x + 16, top: room.chat.y, width: room.chat.w - 32 }]}>
            <KeepDarkScope>
              <GlowTabs
                inDarkRoom
                value={String(heard)}
                onChange={(id) => listen(Number(id) as Side, soundOn)}
                tabs={names.map((name, side) => ({ id: String(side), label: t("liveDuo.chat", { name }) }))}
              />
            </KeepDarkScope>
          </View>
          {([0, 1] as const).map((side) => (
            <LiveDuoChat
              key={streams[side]._id}
              stream={streams[side]}
              active={heard === side}
              box={chatBox}
              viewportHeight={room.chat.h}
              reactions={flows[side]}
            />
          ))}
        </Animated.View>
        {([0, 1] as const).map((side) => (
          <LiveDuoTile
            key={streams[side]._id}
            stream={streams[side]}
            // The picture that was already playing shrinks into place.
            from={side === 0 ? soloBox(size.w, size.h, ratios[0]) : undefined}
            box={solo === side || leaving === other(side) ? soloBox(size.w, size.h, ratios[side]) : room.tiles[side]}
            hidden={leaving === side || (solo !== null && solo !== side)}
            heard={heard === side}
            soundOn={soundOn && focused}
            solo={solo === side}
            quiet={(solo === side && quiet) || leaving !== null}
            focused={focused}
            inset={insets}
            reactions={flows[side]}
            onPress={() => tap(side)}
            onSound={() => listen(side, !(heard === side && soundOn))}
            onSolo={() => (solo === null ? enterSolo(side) : leaveSolo())}
            onClose={() => close(side)}
            onShape={(ratio) => reshape(side, ratio)}
            onEnded={() => ended(side)}
          />
        ))}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1, backgroundColor: "#000" },
  tabs: { position: "absolute", height: TABS_HEIGHT, overflow: "visible" },
});
