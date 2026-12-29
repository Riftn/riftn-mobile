/**
 * The strip of context pills under the live viewer's header.
 *
 * Every live app on a phone puts a scrolling row of small tags here, and the
 * stream page had nowhere to put its own: state, elapsed time and title were
 * competing for the header, which is why the header had grown two lines.
 * Stream details scroll beside the fixed coin and channel points counters.
 *
 * Monochrome, like the rest of the chrome: state is carried by the dot's
 * opacity and the word, never by a hue.
 */
import { LiveDot } from "../common/LiveDot";
import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { LikesPill } from "./LikesPill";
import Avatar from "../common/Avatar";
import { DhbCoin } from "../common/DhbCoin";
import Icon from "../ui/Icon";
import { PointsIcon } from "./PointsIcon";
import { compactPoints } from "../../services/live-rewards.service";
import { formatCompactNumber } from "../../libs/numbers.util";
import { EDGE, TEXT_SHADOW } from "../common/ViewerChrome";

interface Props {
  isLive: boolean;
  isPaused: boolean;
  isEnded: boolean;
  /** Kept for the caller's sake; the strip no longer says anything about it. */
  isScheduled?: boolean;
  /** When the broadcast started, for the running clock. */
  startedAt?: Date | null;
  /** How many are watching. A pill, not a header chip — see the note below. */
  viewerCount?: number;
  title?: string;
  /** DHB gifted to this stream, all told. */
  giftTotal?: number;
  /** Every like and reaction tapped on this live, by anyone. Drawn beside the coins while it is on air. */
  likeTotal?: number;
  /** The live the likes belong to, so its reactions know where the counter is. */
  likesFor?: string;
  pointsBalance?: number | null;
  onPointsPress?: () => void;
  /** The latest faces in the room, newest first, for the "who's here" pill. */
  faces?: { uri?: string; name: string }[];
  /** Opens the Who's here sheet. */
  onOpenAudience?: () => void;
  /**
   * Drawn in place of the plain LIVE tag while the broadcast runs: play /
   * pause and a tag that turns white when the viewer is behind live.
   */
  liveTag?: React.ReactNode;
  /** Subtitles over the picture. Left out for a live that has none. Memoised by the caller. */
  captions?: { on: boolean; onToggle: () => void } | null;
}

const two = (n: number) => (n < 10 ? "0" + n : String(n));

const formatElapsed = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
};

/**
 * The running clock. On its own so each tick redraws this one line of text
 * rather than the whole strip, faces and all, every second of a live.
 */
const ElapsedClock = memo(({ startedAt }: { startedAt: Date }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <Text style={styles.value}>{formatElapsed(now - startedAt.getTime())}</Text>;
});

/** A fact on the picture: text and a shadow, no chip behind it. */
const Pill: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <View style={styles.pill}>{children}</View>
);

const LiveViewerPills: React.FC<Props> = ({
  isLive,
  isPaused,
  isEnded,
  isScheduled,
  startedAt,
  viewerCount,
  title,
  giftTotal,
  likeTotal,
  likesFor,
  pointsBalance,
  onPointsPress,
  faces,
  onOpenAudience,
  liveTag,
  captions,
}) => {
  const { t } = useTranslation();
  /* Reused keys, not new ones: these five words are already translated
     into all 110 locales elsewhere in the bundle, and a fresh set would
     have shipped as English everywhere but here. */
  // The clock only runs while the stream is actually running — an ended
  // stream's clock would otherwise keep counting past the end of it.
  const running = isLive && !isPaused && !!startedAt;

  return (
    <View style={styles.strip}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scroller}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {/* Live and how long, in one tag: red is the only hue on the frame. */}
        {isLive && !isEnded ? (
          <Pill>
            {liveTag && !isPaused ? liveTag : (
              <View style={[styles.liveTag, isPaused && styles.pausedTag]}>
                {!isPaused && <LiveDot size={5} />}
                <Text style={styles.liveText}>{isPaused ? t("ads.statuses.paused") : t("live.statusLive")}</Text>
              </View>
            )}
            {running && startedAt ? <ElapsedClock startedAt={startedAt} /> : null}
          </Pill>
        ) : null}

        {/* Who's here: the newest faces and the head count. Tap for the sheet
            with the host, top tippers, most active and everyone watching. */}
        {onOpenAudience ? (
          <Pressable
            onPress={onOpenAudience}
            accessibilityRole="button"
            accessibilityLabel={t("liveViewer.whosHere")}
            hitSlop={{ top: 8, bottom: 8 }}
          >
            <Pill>
              {faces && faces.length ? (
                <View style={styles.faces}>
                  {faces.slice(0, 3).map((f, i) => (
                    <View key={i} style={[styles.face, i > 0 ? styles.faceOverlap : null]}>
                      <Avatar uri={f.uri} size={18} radius={9} name={f.name} />
                    </View>
                  ))}
                </View>
              ) : (
                <Icon name="Users" size={12} color="rgba(255,255,255,0.85)" strokeWidth={2} />
              )}
              {/* Nobody counted yet (still connecting): no "0 here" for a room you are in. */}
              {(viewerCount ?? 0) > 0 ? (
                <Text style={styles.value}>{t("liveViewer.hereCount", { formatted: formatCompactNumber(viewerCount ?? 0) })}</Text>
              ) : null}
              <Icon name="ChevronRight" size={11} color="rgba(255,255,255,0.6)" strokeWidth={2.4} />
            </Pill>
          </Pressable>
        ) : null}

        {title ? (
          <Pill>
            <Text style={styles.value} numberOfLines={1}>
              {title}
            </Text>
          </Pill>
        ) : null}
      </ScrollView>
      <View style={styles.counters}>
        {captions ? (
          <Pressable
            onPress={captions.onToggle}
            hitSlop={{ top: 9, bottom: 9, left: 8, right: 4 }}
            accessibilityRole="switch"
            accessibilityState={{ checked: captions.on }}
            accessibilityLabel={t("stages.subtitles")}
            testID="live-captions-button"
          >
            <Pill>
              <Icon name="Captions" size={18} color={captions.on ? "#fff" : "rgba(255,255,255,0.6)"} strokeWidth={2} />
            </Pill>
          </Pressable>
        ) : null}
        {(giftTotal ?? 0) > 0 ? (
          <Pill>
            <DhbCoin size={11} />
            <Text style={styles.value}>{formatCompactNumber(giftTotal ?? 0)}</Text>
          </Pill>
        ) : null}
        {isLive && likeTotal != null && likesFor ? <LikesPill count={likeTotal} streamId={likesFor} /> : null}
        {pointsBalance != null && onPointsPress ? (
          <Pressable
            onPress={onPointsPress}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("livePoints.buttonLabel", { count: pointsBalance, formatted: pointsBalance.toLocaleString() })}
            testID="live-points-button"
          >
            <Pill>
              <PointsIcon size={14} color="rgba(255,255,255,0.92)" />
              <Text style={styles.value}>{compactPoints(pointsBalance)}</Text>
            </Pill>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  strip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: EDGE,
    gap: 8,
    marginTop: 8,
  },
  scroller: {
    flex: 1,
    minWidth: 0,
  },
  counters: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  content: {
    gap: 12,
    alignItems: "center",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    height: 28,
    maxWidth: 220,
    paddingHorizontal: 2,
    gap: 5,
  },
  liveTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.8)",
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
  },
  pausedTag: { backgroundColor: "#EF4444" },
  liveText: {
    color: "#fff",
    fontSize: 9.5,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  faces: {
    flexDirection: "row",
    marginLeft: -5,
  },
  face: {
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "rgba(0,0,0,0.55)",
  },
  faceOverlap: {
    marginLeft: -6,
  },
  value: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 11,
    fontWeight: "600",
    flexShrink: 1,
    ...TEXT_SHADOW,
  },
});

const MemoPills = memo(LiveViewerPills);

/**
 * The player re-renders on every chat line and like, and hands `onOpenAudience`
 * a new function each time, which redrew the strip (faces and all) with it.
 * The strip gets one function that never changes and calls whichever is newest.
 */
const LiveViewerPillsShell: React.FC<Props> = (props) => {
  const { onOpenAudience } = props;
  const latest = useRef(onOpenAudience);
  latest.current = onOpenAudience;
  const openAudience = useCallback(() => latest.current?.(), []);
  return <MemoPills {...props} onOpenAudience={onOpenAudience ? openAudience : undefined} />;
};

export default LiveViewerPillsShell;
