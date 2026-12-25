/**
 * The flight of a gift sent to a post: up out of the tip button, then down into
 * the diamond's place. Drawn by the page riftn.com uses, in a see-through layer
 * over the whole app, so it looks the same on the site and in the app.
 *
 * The layer comes up when a post's tip sheet opens and goes away a while after
 * the last gift. When it can't come up the gift simply lands: the tip is paid
 * and counted either way.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { FullWindowOverlay } from "react-native-screens";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { onPostGift, type GemBox, type PostGiftFlight } from "../../libs/post-gifts";
import { GIFT_SHOW_PAGE } from "../LiveProducer/GiftShowOverlay";

/** The tip sheet takes this long to get out of the way. */
const SHEET_GONE_MS = 320;
/** A gift waits this long for the layer, then lands without it. */
const READY_MS = 4000;
/** The longest flight takes under three seconds. */
const LONGEST_MS = 6000;
/** How often the diamond is looked at, so the gift follows a scroll. */
const FOLLOW_MS = 90;
/** The layer stays up this long after it was last needed. */
const STAY_MS = 120_000;

export function PostGiftHost() {
  const web = useRef<WebView>(null);
  const layer = useRef<View>(null);
  const origin = useRef({ x: 0, y: 0 });
  const ready = useRef(false);
  const waiting = useRef<PostGiftFlight | null>(null);
  const flight = useRef<PostGiftFlight | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const follow = useRef<ReturnType<typeof setInterval> | null>(null);
  const [up, setUp] = useState(false);
  const [need, setNeed] = useState(0);
  const { width, height } = useWindowDimensions();
  const screen = useRef({ width, height });
  screen.current = { width, height };

  const run = (js: string) => web.current?.injectJavaScript(`${js}; true;`);
  const later = useCallback((work: () => void, ms: number) => {
    const timer = setTimeout(() => { timers.current.delete(timer); work(); }, ms);
    timers.current.add(timer);
  }, []);

  /** The gift is down, or never got up: the post is told once. */
  const land = useCallback((which: PostGiftFlight | null) => {
    if (!which) return;
    if (flight.current === which) flight.current = null;
    if (waiting.current === which) waiting.current = null;
    if (follow.current && !flight.current) { clearInterval(follow.current); follow.current = null; }
    which.onLand();
  }, []);

  const here = useCallback((box: GemBox): GemBox => ({ ...box, x: box.x - origin.current.x, y: box.y - origin.current.y }), []);

  const start = useCallback(async (job: PostGiftFlight) => {
    const box = await job.gem.measure();
    if (waiting.current !== job) return;
    waiting.current = null;
    if (!box || !ready.current) return land(job);
    flight.current = job;
    run(`window.riftnGiftInto && window.riftnGiftInto(${JSON.stringify(job.key)}, ${JSON.stringify({ target: here(box), light: job.gem.light })})`);
    let last = `${box.x},${box.y}`;
    if (follow.current) clearInterval(follow.current);
    follow.current = setInterval(async () => {
      const now = await job.gem.measure();
      if (flight.current !== job) return;
      const gone = !now || now.y < 0 || now.y + now.height > screen.current.height;
      const at = gone ? "gone" : `${now.x},${now.y}`;
      if (at === last) return;
      last = at;
      run(`window.riftnGiftTarget && window.riftnGiftTarget(${JSON.stringify(gone ? null : here(now))})`);
    }, FOLLOW_MS);
    later(() => { if (flight.current === job) land(job); }, LONGEST_MS);
  }, [here, land, later]);

  useEffect(() => onPostGift({
    warm: () => { setUp(true); setNeed((n) => n + 1); },
    fly: (job) => {
      // One at a time: an earlier gift still in the air lands now.
      land(flight.current);
      land(waiting.current);
      waiting.current = job;
      setUp(true);
      setNeed((n) => n + 1);
      later(() => { if (waiting.current === job && ready.current) void start(job); }, SHEET_GONE_MS);
      later(() => { if (waiting.current === job) land(job); }, READY_MS);
    },
  }), [land, later, start]);

  const drop = useCallback(() => {
    ready.current = false;
    land(flight.current);
    land(waiting.current);
    setUp(false);
  }, [land]);

  useEffect(() => {
    if (!up) return;
    const timer = setTimeout(drop, STAY_MS);
    return () => clearTimeout(timer);
  }, [up, need, drop]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(clearTimeout);
      if (follow.current) clearInterval(follow.current);
      land(flight.current);
      land(waiting.current);
    };
  }, [land]);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    let message: { source?: string; type?: string };
    try { message = JSON.parse(event.nativeEvent.data); } catch { return; }
    if (message.source !== "gift-show") return;
    if (message.type === "landed") return land(flight.current);
    if (message.type !== "ready") return;
    ready.current = true;
    const job = waiting.current;
    if (job) later(() => { if (waiting.current === job) void start(job); }, SHEET_GONE_MS);
  }, [land, later, start]);

  const onLayout = useCallback(() => {
    layer.current?.measureInWindow((x, y) => { origin.current = { x: x || 0, y: y || 0 }; });
  }, []);

  // No web view on the web build; the site draws its own.
  if (Platform.OS === "web" || !up) return null;
  const sheet = (
    <View
      ref={layer}
      collapsable={false}
      onLayout={onLayout}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.stage]}
    >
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
        onError={drop}
        onHttpError={drop}
        onContentProcessDidTerminate={drop}
        onRenderProcessGone={drop}
        style={styles.web}
        containerStyle={styles.web}
      />
    </View>
  );
  // iOS shows a post opened as a sheet above the app's root, so the layer has a window of its own there.
  return Platform.OS === "ios" ? <FullWindowOverlay>{sheet}</FullWindowOverlay> : sheet;
}

const styles = StyleSheet.create({
  stage: { zIndex: 10000, elevation: 10000 },
  web: { flex: 1, backgroundColor: "transparent" },
});

export default PostGiftHost;
