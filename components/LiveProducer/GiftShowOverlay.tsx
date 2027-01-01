/**
 * The animation a tip gift plays over a live: a heart that bursts, a box of
 * chocolates, a marching shield wall, a trophy with fireworks.
 *
 * Every gift has its own. The small ones fill the bottom half, fading out
 * towards the top, and the four biggest take the whole screen. The drawing is
 * the same file riftn.com plays, shown here in a see-through layer over the player, so
 * a gift looks the same on the site and in the app. The layer is made the
 * first time a gift lands, never with the screen.
 *
 * One plays at a time, in the order they arrive. The small gifts (100 to 900)
 * don't wait: each is one icon that climbs the hearts' path, many at once. Nothing here takes a tap off
 * the player or the chat. A gift plays in full for everyone, also on a phone
 * set to show less motion: with nothing on screen a paid gift reads as broken.
 *
 * A live's own screen brings the layer up as it opens, so the first gift does
 * not wait for it. If the page cannot be reached the layer tries again, and
 * again when the next gift lands, instead of staying off for the whole live.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { InteractionManager, Platform, StyleSheet, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tierByKey, type TipTierKey } from "../../config/gift-tiers";
import { REACTION_LANE_WIDTH } from "../../libs/live-reaction-flow";
import { reportError } from "../../libs/errorReporter";
import { dropGiftSounds, playGiftSound, prepareGiftSound, stopGiftSounds } from "../../libs/gift-sound";
import { freshGiftJobs, GIFT_LAYER_RETRY_MS, GIFT_LAYER_READY_MS, type GiftJob } from "../../libs/gift-layer";
import type { TipAnimationItem } from "../../hooks/useTipAnimations";

/** Bump with the page on riftn.com, so nobody plays a stale copy. */
export const GIFT_SHOW_PAGE = "https://riftn.com/gift-show/?v=12";
/** The most gifts waiting for the layer to come up. Older ones give way. */
const MAX_WAITING = 3;
/** A live's screen brings the layer up this long after it opens, once the picture has had its start. */
const WARM_AFTER_MS = 1500;
/** Where the hearts start, from the right and the foot of a live's own screen (ReactionOverlay). */
const HEARTS = { right: 4 + 30, bottom: 104 };
const LANE_FITS = REACTION_LANE_WIDTH * 2;

export function GiftShowOverlay({ items, onIdle, warm = false, sound }: {
  items: TipAnimationItem[];
  /** Nothing left to play, or nothing could be. */
  onIdle?: () => void;
  /** Bring the layer up now, before the first gift, so that one plays at once. */
  warm?: boolean;
  /** How loud this gift is heard here right now, 0 to 1. Without it gifts play in silence. */
  sound?: (item: TipAnimationItem) => number;
}) {
  const insets = useSafeAreaInsets();
  const web = useRef<WebView>(null);
  const seen = useRef(new Set<string>());
  const waiting = useRef<GiftJob[]>([]);
  const ready = useRef(false);
  const size = useRef({ width: 0, height: 0 });
  /** Tries since the layer last came up. */
  const tries = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [wanted, setWanted] = useState(false);
  /** Each try is its own web view; a failed one is taken down first. */
  const [attempt, setAttempt] = useState(0);
  const [down, setDown] = useState(false);
  const attemptNow = useRef(attempt);
  attemptNow.current = attempt;
  /** The try that last failed: one web view can report the same failure twice. */
  const failed = useRef(-1);
  const top = insets.top;
  const idle = useRef(onIdle);
  idle.current = onIdle;
  const soundRef = useRef(sound);
  soundRef.current = sound;
  /** Gifts sent to the page, oldest first, until it reports their first frame. */
  const heard = useRef<TipAnimationItem[]>([]);
  useEffect(() => () => { heard.current = []; stopGiftSounds(); dropGiftSounds(); }, []);

  const play = useCallback((job: GiftJob) => {
    const opts = { name: job.name, target: { x: 34, y: top + 40 } };
    // On a live's own screen a small gift leaves from where the hearts do. A card in the feed has no hearts.
    const from = tierByKey(job.key as TipTierKey).small && size.current.width >= LANE_FITS && size.current.height > 500
      ? { x: size.current.width - HEARTS.right, y: size.current.height - HEARTS.bottom } : undefined;
    web.current?.injectJavaScript(
      `window.riftnGift && window.riftnGift(${JSON.stringify(job.key)}, ${JSON.stringify({ ...opts, from })}); true;`,
    );
  }, [top]);

  useEffect(() => {
    if (!warm || wanted) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const work = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => setWanted(true), WARM_AFTER_MS);
    });
    return () => {
      work.cancel();
      if (timer) clearTimeout(timer);
    };
  }, [warm, wanted]);

  useEffect(() => {
    const fresh = items.filter((item) => !seen.current.has(String(item.id)));
    if (!fresh.length) return;
    for (const item of fresh) seen.current.add(String(item.id));
    if (seen.current.size > 200) seen.current = new Set(items.map((item) => String(item.id)));
    const now = Date.now();
    for (const item of fresh) {
      if (!tierByKey(item.tier as TipTierKey).small && (soundRef.current?.(item) ?? 0) > 0) {
        prepareGiftSound(item.tier);
        heard.current = [...heard.current.slice(-11), item];
      }
      const job = { key: item.tier, name: item.username, at: now };
      if (ready.current) play(job);
      else waiting.current.push(job);
    }
    if (waiting.current.length > MAX_WAITING) waiting.current.splice(0, waiting.current.length - MAX_WAITING);
    if (!wanted) setWanted(true);
    // The layer gave up earlier: a new gift is a reason to try again.
    if (down && !retryTimer.current) {
      tries.current = 0;
      setDown(false);
      setAttempt((n) => n + 1);
    }
  }, [items, wanted, down, play]);

  const fail = useCallback((reason: string) => {
    if (failed.current === attemptNow.current) return;
    failed.current = attemptNow.current;
    ready.current = false;
    const count = tries.current;
    tries.current = count + 1;
    reportError("GiftShowOverlay", [`gift layer did not come up: ${reason}`], {
      level: "warn",
      metadata: { platform: Platform.OS, attempt: count + 1, waiting: waiting.current.length },
    });
    setDown(true);
    if (retryTimer.current) clearTimeout(retryTimer.current);
    const wait = GIFT_LAYER_RETRY_MS[count];
    if (wait == null) {
      // Out of tries for now. The tip card and coins have shown; the next gift tries again.
      retryTimer.current = null;
      waiting.current = [];
      idle.current?.();
      return;
    }
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null;
      setDown(false);
      setAttempt((n) => n + 1);
    }, wait);
  }, []);

  // A page that loads but never reports back counts as a failed try.
  const showing = wanted && !down;
  useEffect(() => {
    if (!showing) return;
    const timer = setTimeout(() => { if (!ready.current) fail("no answer from the page"); }, GIFT_LAYER_READY_MS);
    return () => clearTimeout(timer);
  }, [showing, attempt, fail]);

  useEffect(() => () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
  }, []);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    let message: { source?: string; type?: string; key?: string };
    try { message = JSON.parse(event.nativeEvent.data); } catch { return; }
    if (message.source !== "gift-show") return;
    if (message.type === "start") {
      const i = heard.current.findIndex((item) => item.tier === message.key);
      if (i < 0) return;
      const [item] = heard.current.splice(i, 1);
      // Asked again: the viewer may have muted the live since the gift landed.
      playGiftSound(item.tier, soundRef.current?.(item) ?? 0);
      return;
    }
    if (message.type === "idle") return idle.current?.();
    if (message.type !== "ready") return;
    ready.current = true;
    tries.current = 0;
    // A gift that waited too long for the layer is let go: its tip card has gone.
    for (const job of freshGiftJobs(waiting.current.splice(0), Date.now())) play(job);
  }, [play]);

  const onError = useCallback(() => fail("page did not load"), [fail]);
  const onHttpError = useCallback((event: { nativeEvent?: { statusCode?: number } }) => fail(`page answered ${event?.nativeEvent?.statusCode ?? "an error"}`), [fail]);
  const onGone = useCallback(() => fail("web view stopped"), [fail]);

  // No web view on the web build; the site draws its own.
  if (Platform.OS === "web" || !showing) return null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}
      onLayout={(event) => { size.current = event.nativeEvent.layout; }}>
      <WebView
        key={attempt}
        ref={web}
        source={{ uri: GIFT_SHOW_PAGE }}
        originWhitelist={["https://riftn.com"]}
        javaScriptEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        setSupportMultipleWindows={false}
        androidLayerType="hardware"
        onMessage={onMessage}
        onError={onError}
        onHttpError={onHttpError}
        onContentProcessDidTerminate={onGone}
        onRenderProcessGone={onGone}
        style={styles.web}
        containerStyle={styles.web}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: "transparent" },
});

export default GiftShowOverlay;
