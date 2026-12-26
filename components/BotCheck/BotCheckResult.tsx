/**
 * The three results on riftn.com/botcheck: the meter for an account, the same
 * page for one post, and two accounts side by side. Same as web
 * src/components/app/botcheck/BotCheckResult.tsx.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View, type TextStyle } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import { useTranslation } from "react-i18next";
import Icon, { type IconName } from "../ui/Icon";
import { PageSection, useKitColors } from "../page/PageKit";
import { useAppTheme } from "../../context/ThemeContext";
import { formatCount } from "../../libs/format-count";
import {
  allStats,
  bandOf,
  formatRate,
  pointsToBots,
  replyTotals,
  type Band,
  type BotCheck,
  type CheckedPost,
  type Signal,
  type SignalKey,
} from "../../libs/botcheck";

export function useBotCheckText() {
  const { t } = useTranslation();
  return (key: string, opts?: Record<string, unknown>) => t(`botCheckPage.${key}`, opts ?? {}) as string;
}
type Tx = ReturnType<typeof useBotCheckText>;

export const INK = "#FFFFFF";
export const MUTED = "rgba(255,255,255,0.8)";

/** Words use the ink, shapes the fill: on light pages the inks go dark enough to read. */
const DARK_TONES = {
  few: { ink: "#5fd694", fill: "#5fd694" },
  some: { ink: "#e8cf62", fill: "#e8cf62" },
  strong: { ink: "#ffb454", fill: "#ffb454" },
  veryStrong: { ink: "#ff8a6b", fill: "#ff7a5c" },
  plain: "hsla(0, 0%, 100%, 0.88)",
  soft: "hsla(0, 0%, 100%, 0.5)",
};
const LIGHT_TONES: typeof DARK_TONES = {
  few: { ink: "#0a5c33", fill: "#1f9d5b" },
  some: { ink: "#6b5200", fill: "#e0b61a" },
  strong: { ink: "#7d4300", fill: "#f08a1d" },
  veryStrong: { ink: "#9b1c10", fill: "#d8402b" },
  plain: "hsla(240, 8%, 7%, 1)",
  soft: "hsla(240, 4%, 20%, 0.5)",
};
const useTones = () => (useAppTheme().isLight ? LIGHT_TONES : DARK_TONES);

const BAND_TITLE: Record<Band, string> = { few: "bandFew", some: "bandSome", strong: "bandStrong", veryStrong: "bandVeryStrong" };
const SIGNAL_TITLE: Record<SignalKey, string> = { pl: "sigPl", pr: "sigPr", q: "sigQ", rpl: "sigRpl" };
const SIGNAL_ROW: Record<SignalKey, string> = { pl: "rowPl", pr: "rowPr", q: "rowQ", rpl: "rowRpl" };
const SIGNAL_ORDER: SignalKey[] = ["pl", "pr", "q", "rpl"];

function Rule() {
  const c = useKitColors();
  return <View style={[styles.rule, { backgroundColor: c.hairline }]} />;
}

/** One row of a list, with a hairline under all but the last. */
function Row({ last, children, style }: { last: boolean; children: React.ReactNode; style?: object }) {
  const c = useKitColors();
  return <View style={[styles.row, { borderBottomWidth: last ? 0 : 1, borderBottomColor: c.hairline }, style]}>{children}</View>;
}

function Avatar({ post, size }: { post: CheckedPost; size: number }) {
  const c = useKitColors();
  const box = { width: size, height: size, borderRadius: size * 0.2, backgroundColor: c.chipBg };
  return post.author.avatar ? <Image source={{ uri: post.author.avatar }} style={box} contentFit="cover" /> : <View style={box} />;
}

const DIAL_WIDTH = 260;
const DIAL_ARCS: [number, number, Band][] = [[0, 24.2, "few"], [25.8, 49.2, "some"], [50.8, 74.2, "strong"], [75.8, 100, "veryStrong"]];
/** Space either side of the needle, in points of the scale. */
const NEEDLE_GAP = 2.2;

function dialPoint(p: number, r: number) {
  const a = Math.PI * (1 - p / 100);
  return `${(130 + r * Math.cos(a)).toFixed(2)} ${(122 - r * Math.sin(a)).toFixed(2)}`;
}

/** Half-circle meter: green on the left at 0, red on the right at 100. */
function Dial({ score, tx }: { score: number; tx: Tx }) {
  const tones = useTones();
  const p = Math.min(98.5, Math.max(1.5, score));
  const pieces = DIAL_ARCS.flatMap(([from, to, band]) =>
    ([[from, Math.min(to, p - NEEDLE_GAP)], [Math.max(from, p + NEEDLE_GAP), to]] as const)
      .filter(([a, b]) => b - a > 0.3)
      .map(([a, b]) => ({ band, d: `M${dialPoint(a, 104)}A104 104 0 0 1 ${dialPoint(b, 104)}` })),
  );
  return (
    <View style={styles.dial} accessible accessibilityRole="image" accessibilityLabel={`${score} ${tx("outOf")}`}>
      <View style={{ width: DIAL_WIDTH, height: 134, direction: "ltr" }}>
        <Svg width={DIAL_WIDTH} height={134} viewBox="0 0 260 134">
          {pieces.map(({ band, d }) => (
            <Path key={d} d={d} stroke={tones[band].fill} strokeWidth={16} fill="none" />
          ))}
          <Path d={`M${dialPoint(p, 91)}L${dialPoint(p, 117)}`} stroke={tones.plain} strokeWidth={6} strokeLinecap="round" />
        </Svg>
        <Text allowFontScaling={false} style={[styles.dialScore, { color: tones.plain }]}>{score}</Text>
      </View>
      <View style={[styles.dialEnds, { direction: "ltr" }]}>
        <Text style={[styles.end, { color: tones.few.ink }]}>{tx("looksReal")}</Text>
        <Text style={styles.small}>{tx("outOf")}</Text>
        <Text style={[styles.end, { color: tones.veryStrong.ink, textAlign: "right" }]}>{tx("looksBotted")}</Text>
      </View>
    </View>
  );
}

function Verdict({ check, tx }: { check: BotCheck; tx: Tx }) {
  if (check.score === null) {
    return (
      <View style={{ marginTop: 12, gap: 4 }}>
        <Text style={styles.verdict}>{tx("noScore")}</Text>
        <Text style={styles.small}>{tx(check.why === "limit" ? "noScoreLimit" : "noScoreThin")}</Text>
      </View>
    );
  }
  return (
    <View style={{ marginTop: 12, gap: 4 }}>
      <Text style={styles.verdict}>{tx(BAND_TITLE[bandOf(check.score)])}</Text>
      <Text style={styles.small}>{tx("above", { above: check.above, others: check.others })}</Text>
      <Text style={[styles.small, { marginTop: 4 }]}>{tx("proof")}</Text>
    </View>
  );
}

/** Likes on the post next to likes on each kind of reply, on one scale. */
function ReplyBars({ posts, tx }: { posts: CheckedPost[]; tx: Tx }) {
  const tones = useTones();
  const totals = replyTotals(posts);
  if (!totals) return null;
  const many = posts.length > 1;
  const top = Math.max(totals.post, totals.for, totals.against, totals.unclear, 1);
  const rows: [string, number, string][] = [
    [many ? "barPosts" : "barPost", totals.post, tones.plain],
    ["barFor", totals.for, tones.few.fill],
    ["barAgainst", totals.against, tones.veryStrong.fill],
    ["barUnclear", totals.unclear, tones.soft],
  ];
  return (
    <View testID="botcheck-bars">
      <Rule />
      <Text style={styles.headline}>
        {tx(many ? "barsHeadlineMany" : "barsHeadlineOne", { likes: formatCount(totals.post), supporters: formatCount(totals.for) })}
      </Text>
      <View style={{ marginTop: 12, gap: 10 }}>
        {rows.map(([label, value, color]) => (
          <View key={label} style={styles.barRow}>
            <Text style={[styles.small, { width: 116 }]}>{tx(label)}</Text>
            <View style={styles.barLane}>
              {/* The number keeps its own room, so the longest bar never pushes it off. */}
              <View style={{ flex: value / top, minWidth: 3, height: 24, borderRadius: 6, backgroundColor: color }} />
              <Text style={styles.barValue}>{formatCount(value)}</Text>
              <View style={{ flex: 1 - value / top }} />
            </View>
          </View>
        ))}
      </View>
      <Text style={[styles.small, { marginTop: 12 }]}>{tx("barsNote")}</Text>
    </View>
  );
}

function SignalList({ title, ink, icon, signals, empty, tx }: { title: string; ink: string; icon: IconName; signals: Signal[]; empty: string; tx: Tx }) {
  return (
    <View>
      <Text style={[styles.listTitle, { color: ink }]}>{title}</Text>
      {signals.map((s, i) => (
        <Row key={s.k} last={i === signals.length - 1}>
          <Icon name={icon} size={20} color={ink} />
          <View style={styles.grow}>
            <Text style={styles.strong}>{tx(SIGNAL_TITLE[s.k], { value: formatRate(s.v) })}</Text>
            <Text style={[styles.small, { marginTop: 2 }]}>{tx("sigTypical", { typical: formatRate(s.mid, s.k === "q") })}</Text>
          </View>
        </Row>
      ))}
      {signals.length ? null : <Text style={[styles.small, { marginTop: 8 }]}>{empty}</Text>}
    </View>
  );
}

/** Every number the check read, one column per account. */
function AllStats({ checks, tx }: { checks: BotCheck[]; tx: Tx }) {
  const columns = checks.map(allStats);
  const lookup = columns.map((groups) => new Map(groups.flatMap((g) => g.stats.map((s) => [s.key, s] as const))));
  return (
    <PageSection title={tx("statsTitle")}>
      <Text style={styles.small}>{tx("statsNote")}</Text>
      {columns[0].map((group) => (
        <View key={group.key} style={{ marginTop: 20 }} testID={`botcheck-${group.key}`}>
          <Text style={styles.strong}>{tx(group.key)}</Text>
          {group.stats.map((s, i) => (
            <Row key={s.key} last={i === group.stats.length - 1} style={styles.statRow}>
              <Text style={[styles.small, styles.grow]}>{tx(s.key)}</Text>
              {lookup.map((values, column) => {
                const stat = values.get(s.key);
                return (
                  <Text key={column} style={[styles.statValue, checks.length > 1 && { width: 64 }]}>
                    {stat ? formatRate(stat.value, stat.percent) : "–"}
                  </Text>
                );
              })}
            </Row>
          ))}
        </View>
      ))}
    </PageSection>
  );
}

function TopReplies({ post, tx }: { post: CheckedPost; tx: Tx }) {
  const tones = useTones();
  if (!post.top.length) return null;
  const moods = {
    supportive: { label: "barFor", ink: tones.few.ink },
    critical: { label: "barAgainst", ink: tones.veryStrong.ink },
    unclear: { label: "barUnclear", ink: MUTED },
  };
  return (
    <PageSection title={tx("repliesTitle")}>
      {post.top.map((r, i) => (
        <Row key={i} last={i === post.top.length - 1}>
          <Text style={[styles.statValue, { width: 48 }]}>{formatCount(r.likes)}</Text>
          <View style={styles.grow}>
            <Text style={styles.body}>{r.text || tx("pictureOnly")}</Text>
            {r.mood ? <Text style={[styles.end, { color: moods[r.mood].ink, marginTop: 2 }]}>{tx(moods[r.mood].label)}</Text> : null}
          </View>
        </Row>
      ))}
    </PageSection>
  );
}

export function BotCheckResult({ check, single, onOpenPost }: { check: BotCheck; single: boolean; onOpenPost: (post: CheckedPost) => void }) {
  const tx = useBotCheckText();
  const tones = useTones();
  const first = check.posts[0];
  const detail = single
    ? tx("views", { views: formatCount(first.m.V ?? 0) })
    : tx("followers", { followers: formatCount(first.author.followers) });
  return (
    <>
      <PageSection>
        {check.score !== null ? <Dial score={check.score} tx={tx} /> : null}
        <View style={[styles.who, check.score !== null && { marginTop: 20 }]}>
          <Avatar post={first} size={44} />
          <View style={styles.grow}>
            <Text numberOfLines={1} style={styles.name}>{first.author.name}</Text>
            <Text numberOfLines={1} style={styles.small}>@{first.author.handle} · {detail}</Text>
          </View>
        </View>
        {single && first.text ? <Text style={[styles.postText, { marginTop: 12 }]}>{first.text}</Text> : null}
        <Verdict check={check} tx={tx} />
        <ReplyBars posts={check.posts} tx={tx} />
        <Rule />
        <View style={{ gap: 20 }}>
          <SignalList title={tx("pointsBots")} ink={tones.veryStrong.ink} icon="TriangleAlert" signals={check.signals.filter(pointsToBots)} empty={tx("nothingBots")} tx={tx} />
          <SignalList title={tx("pointsReal")} ink={tones.few.ink} icon="Check" signals={check.signals.filter((s) => !pointsToBots(s))} empty={tx("nothingReal")} tx={tx} />
        </View>
      </PageSection>
      <AllStats checks={[check]} tx={tx} />
      {single ? (
        <TopReplies post={first} tx={tx} />
      ) : (
        <PageSection title={tx("postsTitle")}>
          {check.posts.map((p, i) => (
            <Pressable key={p.id} onPress={() => onOpenPost(p)} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
              <Row last={i === check.posts.length - 1}>
                <View style={styles.grow}>
                  <Text numberOfLines={2} style={styles.strong}>{p.text || tx("pictureOnly")}</Text>
                  <Text style={[styles.small, { marginTop: 2 }]}>{tx("postStats", { likes: formatCount(p.m.L), replies: formatCount(p.replies) })}</Text>
                </View>
              </Row>
            </Pressable>
          ))}
        </PageSection>
      )}
    </>
  );
}

export function BotCheckCompare({ a, b, onOpen }: { a: BotCheck; b: BotCheck; onOpen: (handle: string) => void }) {
  const tx = useBotCheckText();
  const tones = useTones();
  const sides = [a, b];
  const pairs = SIGNAL_ORDER.flatMap((k) => {
    const [x, y] = sides.map((s) => s.signals.find((signal) => signal.k === k));
    return x && y ? [{ k, x, y }] : [];
  });
  const value = (s: Signal, other: Signal) => (
    <Text style={[styles.pairValue, s.pts > other.pts && { color: tones.strong.ink }]}>{formatRate(s.v, s.k === "q")}</Text>
  );
  return (
    <>
      <PageSection>
        <View style={{ flexDirection: "row", gap: 12 }}>
          {sides.map((s, i) => (
            <Pressable key={i} onPress={() => onOpen(s.posts[0].author.handle)} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, minWidth: 0, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ alignItems: "center" }}>
                <Avatar post={s.posts[0]} size={64} />
                <Text numberOfLines={1} style={[styles.name, { marginTop: 8 }]}>{s.posts[0].author.name}</Text>
                <Text numberOfLines={1} style={styles.small}>{tx("followers", { followers: formatCount(s.posts[0].author.followers) })}</Text>
                <Text allowFontScaling={false} style={[styles.bigScore, { color: s.score === null ? tones.soft : tones[bandOf(s.score)].ink }]}>{s.score ?? "–"}</Text>
                <Text style={[styles.strong, { textAlign: "center" }]}>{tx(s.score === null ? "noScore" : BAND_TITLE[bandOf(s.score)])}</Text>
              </View>
            </Pressable>
          ))}
        </View>
        {sides.some((s) => s.score === null) ? (
          <Text style={[styles.small, { marginTop: 12, textAlign: "center" }]}>{tx(sides.some((s) => s.why === "limit") ? "noScoreLimit" : "noScoreThin")}</Text>
        ) : (
          <View style={{ marginTop: 28, direction: "ltr" }}>
            <View style={{ height: 10 }}>
              <LinearGradient
                colors={[tones.few.fill, tones.some.fill, tones.strong.fill, tones.veryStrong.fill]}
                locations={[0, 0.45, 0.68, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{ height: 10, borderRadius: 5 }}
              />
              {sides.map((s, i) => (
                <View key={i} style={[styles.marker, { left: `${Math.min(99, Math.max(1, s.score ?? 0))}%`, backgroundColor: tones.plain }]} />
              ))}
            </View>
            <View style={styles.dialEnds}>
              <Text style={[styles.end, { color: tones.few.ink }]}>0 · {tx("looksReal")}</Text>
              <Text style={[styles.end, { color: tones.veryStrong.ink, textAlign: "right" }]}>100 · {tx("looksBotted")}</Text>
            </View>
          </View>
        )}
        <View style={{ marginTop: 16 }}>
          {pairs.map(({ k, x, y }, i) => (
            <Row key={k} last={i === pairs.length - 1} style={{ alignItems: "center", gap: 8 }}>
              {value(x, y)}
              <Text style={[styles.small, { width: 150, textAlign: "center" }]}>{tx(SIGNAL_ROW[k])}</Text>
              {value(y, x)}
            </Row>
          ))}
        </View>
        <Text style={[styles.small, { marginTop: 12 }]}>{tx("compareNote")} {tx("proof")}</Text>
      </PageSection>
      <AllStats checks={sides} tx={tx} />
    </>
  );
}

const NUMBERS: TextStyle = { fontVariant: ["tabular-nums"] };
const styles = StyleSheet.create({
  rule: { height: 1, marginVertical: 20 },
  row: { flexDirection: "row", gap: 12, paddingVertical: 12 },
  grow: { flex: 1, minWidth: 0 },
  small: { fontSize: 13, lineHeight: 18, color: MUTED },
  strong: { fontSize: 14, lineHeight: 19, fontWeight: "600", color: INK },
  body: { fontSize: 14, lineHeight: 19, color: INK },
  name: { fontSize: 15, lineHeight: 20, fontWeight: "600", color: INK },
  postText: { fontSize: 15, lineHeight: 21, color: INK },
  verdict: { fontSize: 19, lineHeight: 24, fontWeight: "600", color: INK },
  headline: { fontSize: 17, lineHeight: 23, fontWeight: "600", color: INK },
  listTitle: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
  who: { flexDirection: "row", alignItems: "center", gap: 12 },
  dial: { alignSelf: "center", width: DIAL_WIDTH, maxWidth: "100%" },
  dialScore: { position: "absolute", left: 0, right: 0, bottom: 8, textAlign: "center", fontSize: 58, lineHeight: 62, fontWeight: "700", letterSpacing: -2, ...NUMBERS },
  dialEnds: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginTop: 10 },
  end: { fontSize: 13, lineHeight: 18, fontWeight: "600", flexShrink: 1 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  barLane: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" },
  barValue: { fontSize: 14, lineHeight: 19, fontWeight: "600", color: INK, marginLeft: 10, ...NUMBERS },
  statRow: { alignItems: "baseline", paddingVertical: 10 },
  statValue: { fontSize: 14, lineHeight: 19, fontWeight: "600", color: INK, textAlign: "right", ...NUMBERS },
  pairValue: { flex: 1, textAlign: "center", fontSize: 16, lineHeight: 21, fontWeight: "600", color: INK, ...NUMBERS },
  bigScore: { marginTop: 10, fontSize: 56, lineHeight: 62, fontWeight: "700", letterSpacing: -2, ...NUMBERS },
  marker: { position: "absolute", top: -8, width: 6, height: 26, marginLeft: -3, borderRadius: 3 },
});
