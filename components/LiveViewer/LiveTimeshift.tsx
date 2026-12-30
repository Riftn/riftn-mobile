/**
 * The LIVE tag on a live: red at the edge, white with how far back once
 * behind, tap to catch up. The tag, the timeline (LiveScrubBar) and the pause
 * mark share one player read every 500 ms without updating the viewer screen.
 */
import { LiveDot } from "../common/LiveDot";
import React, { memo, useLayoutEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { formatBehind, isBehindLive, subscribeTimeshift, type LiveTimeshift, type TimeshiftSnap } from "../../libs/liveTimeshift";

export function useTimeshiftSnap(timeshift: LiveTimeshift | null | undefined): TimeshiftSnap | null {
  const [snap, setSnap] = useState<TimeshiftSnap | null>(null);
  useLayoutEffect(() => {
    if (!timeshift) {
      setSnap(null);
      return;
    }
    return subscribeTimeshift(timeshift, setSnap);
  }, [timeshift]);
  return snap;
}

export const LiveTimeshiftTag = memo(function LiveTimeshiftTag({ timeshift }: { timeshift: LiveTimeshift }) {
  const { t } = useTranslation();
  const snap = useTimeshiftSnap(timeshift);
  const behind = isBehindLive(snap);
  return (
    <View style={styles.row}>
      {behind && snap ? (
        <Pressable
          onPress={timeshift.goLive}
          hitSlop={{ top: 10, bottom: 10, left: 4, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={t("liveViewer.backToLive")}
        >
          {/* Fill on an inner View: Pressable fills get repainted by the tone pass. */}
          <View style={[styles.tag, styles.tagBehind]}>
            <LiveDot size={5} />
            <Text style={[styles.tagText, styles.tagTextBehind]}>{t("live.statusLive")}</Text>
            <Text style={styles.behindText}>{formatBehind(snap.behind)}</Text>
          </View>
        </Pressable>
      ) : (
        <View style={styles.tag}>
          <LiveDot size={5} />
          <Text style={styles.tagText}>{t("live.statusLive")}</Text>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.8)",
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  tagBehind: {
    backgroundColor: "#fff",
  },
  tagText: {
    color: "#fff",
    fontSize: 9.5,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  tagTextBehind: {
    color: "#000",
    textShadowColor: "transparent",
  },
  behindText: {
    color: "rgba(0,0,0,0.6)",
    fontSize: 9.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
