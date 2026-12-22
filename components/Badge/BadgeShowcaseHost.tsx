/**
 * Mounted once beside the navigator. Renders nothing until a badge is
 * tapped; living up here keeps the showcase out of the card it was opened
 * from, so taps inside it never reach a feed card or profile row.
 */
import React, { useEffect, useState } from "react";
import { InteractionManager, Platform, StatusBar, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { assetDataUrl, loadBadgePage } from "./StickerStage";
import { BADGE_ORDER, badgeImage } from "../../libs/misc";
import BadgeShowcase from "./BadgeShowcase";
import StreamerShowcase from "./StreamerShowcase";
import { closeBadgeShowcase, useBadgeShowcaseRequest } from "../../libs/badgeShowcase";
import { useAppTheme } from "../../context/ThemeContext";
import { setNavigationBarDarkIcons } from "../../modules/system-bars";

/**
 * A blank page kept alive off screen. With no WebView open the system shuts
 * its web process down, so every badge tap paid for starting it again before
 * the sticker could draw (Requests 545f4525: "every badge opens slowly").
 * One tiny page held open keeps that process warm for the next tap.
 */
const WARM_PAGE = { html: "<!doctype html><html><head></head><body></body></html>" };

function WarmWebView() {
  return (
    <View pointerEvents="none" style={styles.warm} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <WebView source={WARM_PAGE} originWhitelist={["*"]} javaScriptEnabled scrollEnabled={false} style={styles.warmWeb} containerStyle={styles.warmWeb} />
    </View>
  );
}

export default function BadgeShowcaseHost() {
  const request = useBadgeShowcaseRequest();
  const [warm, setWarm] = useState(false);
  useEffect(() => {
    const work = InteractionManager.runAfterInteractions(() => {
      setWarm(true);
      void loadBadgePage().catch(() => {});
      // Read local assets while idle, before a tap needs the WebView payload.
      void (async () => {
        for (const tier of BADGE_ORDER) {
          const art = badgeImage(tier, "light") ?? badgeImage(tier);
          if (art !== undefined) await assetDataUrl(art).catch(() => {});
        }
      })();
    });
    return () => work.cancel();
  }, []);
  // The showcase is a black stage in its own window, and a window takes its
  // clock and gesture bar colours from the app at the moment it opens. On a
  // light theme those are dark, on black. Turn them light first, then open.
  const { isLight } = useAppTheme();
  const open = !!request;
  const [barsReady, setBarsReady] = useState(false);
  useEffect(() => {
    if (!open || !isLight) return;
    let live = true;
    StatusBar.setBarStyle("light-content");
    const bars = Platform.OS === "android" ? setNavigationBarDarkIcons(false) : null;
    Promise.resolve(bars).catch(() => {}).then(() => { if (live) setBarsReady(true); });
    return () => {
      live = false;
      setBarsReady(false);
      StatusBar.setBarStyle("dark-content");
      if (Platform.OS === "android") void setNavigationBarDarkIcons(true);
    };
  }, [open, isLight]);
  const warmer = warm ? <WarmWebView /> : null;
  if (!request || (isLight && !barsReady)) return warmer;
  if (request.kind === "streamer") {
    return (
      <>
        {warmer}
        <StreamerShowcase
          key={request.id}
          badgeId={request.badgeId}
          address={request.address}
          canSelect={request.canSelect}
          anchor={request.anchor}
          onClose={closeBadgeShowcase}
        />
      </>
    );
  }
  return (
    <>
      {warmer}
      <BadgeShowcase
        key={request.id}
        tier={request.tier}
        promotedFrom={request.promotedFrom}
        holder={request.holder ?? null}
        anchor={request.anchor}
        onClose={closeBadgeShowcase}
      />
    </>
  );
}

const styles = StyleSheet.create({
  warm: { position: "absolute", left: -10, top: -10, width: 1, height: 1, opacity: 0.01, overflow: "hidden" },
  warmWeb: { width: 1, height: 1, backgroundColor: "transparent" },
});
