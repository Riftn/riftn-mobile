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
 * One plays at a time, in the order they arrive. Nothing here takes a tap off
 * the player or the chat, and anyone who asked for less motion gets the tip
 * card alone.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { TipAnimationItem } from "../../hooks/useTipAnimations";

/** Bump with the page on riftn.com, so nobody plays a stale copy. */
export const GIFT_SHOW_PAGE = "https://riftn.com/gift-show/?v=2";
/** The most gifts waiting for the layer to come up. Older ones give way. */
const MAX_WAITING = 3;

type Job = { key: string; name?: string };

export function GiftShowOverlay({ items, onIdle }: {
  items: TipAnimationItem[];
  /** Nothing left to play, or nothing could be. */
  onIdle?: () => void;
}) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const web = useRef<WebView>(null);
  const seen = useRef(new Set<string>());
  const waiting = useRef<Job[]>([]);
  const ready = useRef(false);
  const [mounted, setMounted] = useState(false);
  const [broken, setBroken] = useState(false);
  const top = insets.top;

  const play = useCallback((job: Job) => {
    const opts = { name: job.name, target: { x: 34, y: top + 40 } };
    web.current?.injectJavaScript(
      `window.riftnGift && window.riftnGift(${JSON.stringify(job.key)}, ${JSON.stringify(opts)}); true;`,
    );
  }, [top]);

  useEffect(() => {
    const fresh = items.filter((item) => !seen.current.has(String(item.id)));
    if (!fresh.length) return;
    for (const item of fresh) seen.current.add(String(item.id));
    if (reduced || broken) return;
    for (const item of fresh) {
      const job = { key: item.tier, name: item.username };
      if (ready.current) play(job);
      else waiting.current.push(job);
    }
    if (waiting.current.length > MAX_WAITING) waiting.current.splice(0, waiting.current.length - MAX_WAITING);
    if (!mounted) setMounted(true);
  }, [items, reduced, broken, mounted, play]);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    let message: { source?: string; type?: string };
    try { message = JSON.parse(event.nativeEvent.data); } catch { return; }
    if (message.source !== "gift-show") return;
    if (message.type === "idle") return onIdle?.();
    if (message.type !== "ready") return;
    ready.current = true;
    for (const job of waiting.current.splice(0)) play(job);
  }, [play, onIdle]);

  const fail = useCallback(() => {
    ready.current = false;
    waiting.current = [];
    setBroken(true);
    onIdle?.();
  }, [onIdle]);

  // No web view on the web build; the site draws its own.
  if (Platform.OS === "web" || !mounted || broken) return null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <WebView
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
        onError={fail}
        onHttpError={fail}
        onContentProcessDidTerminate={fail}
        onRenderProcessGone={fail}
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
