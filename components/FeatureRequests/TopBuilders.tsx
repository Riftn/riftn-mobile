/**
 * Top builders — "Score Bars" on the Requests Shipped tab (same as web's
 * TopBuildersCard). Each person's bar is split into Shipped / Votes /
 * Comments. Tap a row for the breakdown and their profile. Signed-in people
 * outside the top rows get "You" pinned above the bottom bar (TopBuildersPin).
 */
import React, { memo, useCallback, useMemo, useState } from "react";
import { View, Text, Pressable, StyleSheet, Platform, Modal } from "react-native";
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { supabase } from "../../services/supabase";
import { useAppTheme } from "../../context/ThemeContext";
import { useUser } from "../../context/AuthContext";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import ThemePanel from "../ui/ThemePanel";
import Avatar from "../common/Avatar";
import AccountBadge from "../common/AccountBadge";
import { ThemeIcon } from "../page/PageKit";
import { getAvatarUrl } from "../../libs/misc";
import { useFlatStyles } from "../page/openPage";
import Icon from "../ui/Icon";
import DraggableSheet from "../ui/DraggableSheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SHEET_GLASS_BORDER, SHEET_GLASS_FILL_UNBLURRED } from "../../theme/sheetGlass";
import { getAccountProfile, getAccountSummaries } from "../../services/user.service";
import {
  fetchBuilderRows, rankBuilders, periodStart, SHIPPED_POINTS, VOTE_POINTS, COMMENT_POINTS, COMMENT_CAP, REPLY_POINTS, REPLY_CAP,
  type BuilderPeriod, type BuilderProfile, type BuilderRequestRow, type BuilderCommentRow, type TopBuilder,
} from "../../libs/top-builders";

import { formatCount } from '../../libs/format-count';
import { personName } from "../../libs/person-name";
import { holdPerson } from "../../libs/item-menu";
const SHOWN = 8;
/** Extra rows added per "Show more" tap once the full list is open. */
const PAGE = 20;
const VOTES_COLOR = "rgb(245,200,75)";
const COMMENTS_COLOR = "rgb(125,211,252)";
/** Ranked rows still without a name get a one-by-one lookup, best first. */
const SINGLE_LOOKUPS = 30;

/** Batches of a hundred; a failed batch only loses its own names, not the whole board's. */
async function lookupProfiles(wallets: string[]): Promise<BuilderProfile[]> {
  const unique = [...new Set(wallets.filter(Boolean).map((w) => w.toLowerCase()))];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += 100) batches.push(unique.slice(i, i + 100));
  const results = await Promise.all(batches.map((batch) => getAccountSummaries(batch).catch(() => [])));
  return results.flat();
}

/** Single account reads can use the API relay when the batch request cannot get through. */
async function lookupSingly(wallets: string[]): Promise<Map<string, BuilderProfile>> {
  const found = new Map<string, BuilderProfile>();
  await Promise.all(wallets.map(async (wallet) => {
    const account = await getAccountProfile(wallet).catch(() => undefined);
    const address = (account?.address || account?.walletAddress || "").toLowerCase();
    // Only the profile owned by this wallet may name it.
    if (!account || address !== wallet || !(account.username || account.displayName)) return;
    found.set(wallet, { address, username: account.username || null, displayName: account.displayName || null, avatarImageUrl: account.avatarImageUrl || null });
  }));
  return found;
}

/** "How points work": the info button opens a small drawer with the rule. */
function PointsInfo({ shippedColor }: { shippedColor: string }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const pts = (n: number) => (n === 1 ? t("features.topBuilders.pt", "1 pt") : t("features.topBuilders.pts", "{{n}} pts", { n }));
  const rows: [string, number, string][] = [
    [shippedColor, SHIPPED_POINTS, t("features.topBuilders.infoShipped", "per shipped request")],
    [VOTES_COLOR, VOTE_POINTS, t("features.topBuilders.infoVote", "per upvote on your requests")],
    [COMMENTS_COLOR, COMMENT_POINTS, t("features.topBuilders.infoComment", "per comment on someone else's request")],
    [COMMENTS_COLOR, REPLY_POINTS, t("features.topBuilders.infoReply", "for your first response after each Assistant message on your own Build (up to {{n}} per Build)", { n: REPLY_CAP })],
  ];
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={t("features.topBuilders.infoLabel", "How points work")}
        style={({ pressed }) => [styles.infoBtn, pressed && { opacity: 0.6 }]}
      >
        <Text style={styles.legendText}>{t("features.topBuilders.points", "Points")}</Text>
        <Icon name="Info" size={14} color="#A1A1AA" />
      </Pressable>
      <Modal visible={open} transparent animationType="none" statusBarTranslucent onRequestClose={close}>
        <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(140)} style={StyleSheet.absoluteFill}>
          <Pressable style={styles.infoScrim} onPress={close} accessibilityRole="button" accessibilityLabel={t("common.close", "Close")} />
        </Animated.View>
        <DraggableSheet onPullClose={close} entering={SlideInDown.duration(220)} exiting={SlideOutDown.duration(180)} style={[styles.infoSheet, { paddingBottom: insets.bottom + 18 }]}>
          <View style={styles.infoHandleZone}>
            <View style={styles.infoHandle} />
            <Text style={styles.infoTitle}>{t("features.topBuilders.infoTitle", "How points work")}</Text>
          </View>
          {rows.map(([c, n, label]) => (
            <View key={label} style={styles.infoRow}>
              <View style={[styles.dot, { backgroundColor: c }]} />
              <Text style={styles.infoPts}>{pts(n)}</Text>
              <Text style={styles.infoText}>{label}</Text>
            </View>
          ))}
          <Text style={styles.infoCap}>{t("features.topBuilders.commentCap", "Comments earn up to {{n}} points per period. Build replies count on top, up to {{r}} points per Build.", { n: COMMENT_CAP * COMMENT_POINTS, r: REPLY_CAP * REPLY_POINTS })}</Text>
        </DraggableSheet>
        </GestureHandlerRootView>
      </Modal>
    </>
  );
}

function useTopBuilderRows(since: number) {
  return useQuery({
    queryKey: ["feature-top-builders", "activity", since],
    queryFn: async () => {
      // Older database deployments still serve the board during rollout.
      let legacy = false;
      const [requests, commentRows]: [BuilderRequestRow[], BuilderCommentRow[]] = await Promise.all([
        fetchBuilderRows<BuilderRequestRow>(async (limit, afterId) => {
          if (!legacy) {
            const activity = supabase.rpc('builder_request_activity', {
              p_since: since ? new Date(since).toISOString() : null,
            }).order('id').limit(limit);
            const result = await (afterId === null ? activity : activity.gt('id', afterId));
            if (result.error?.code !== 'PGRST202') return result;
            legacy = true;
          }
          const query = supabase
            .from("feature_requests")
            .select("id,author_wallet_address,status,vote_count,created_at,updated_at")
            .order("id")
            .limit(limit);
          return afterId === null ? query : query.gt("id", afterId);
        }),
        fetchBuilderRows((limit, afterId) => {
          const query = supabase
            .from("feature_request_comments")
            .select("id,wallet_address,feature_request_id,created_at")
            .order("id")
            .limit(limit);
          return afterId === null ? query : query.gt("id", afterId);
        }),
      ]);
      const profiles = await lookupProfiles([
        ...requests.map(row => row.author_wallet_address),
        ...commentRows.map(row => row.wallet_address),
      ]);
      return { requests, comments: commentRows, profiles };
    },
    staleTime: 5 * 60_000,
  });
}

function useTopBuilders(period: BuilderPeriod) {
  const since = periodStart(period);
  const q = useTopBuilderRows(since);
  const ranked = useMemo(
    () => (q.data ? rankBuilders(q.data.requests, q.data.comments, since, q.data.profiles) : []),
    [q.data, since],
  );
  const unnamed = useMemo(
    () => ranked.filter((b) => !b.username && !b.displayName).slice(0, SINGLE_LOOKUPS).map((b) => b.wallet),
    [ranked],
  );
  const names = useQuery({
    queryKey: ["feature-top-builders", "names", unnamed.join(",")],
    enabled: unnamed.length > 0,
    queryFn: () => lookupSingly(unnamed),
    staleTime: 5 * 60_000,
  });
  const builders = useMemo(() => {
    const found = names.data;
    if (!found?.size) return ranked;
    return ranked.map((b) => {
      const p = found.get(b.wallet);
      return p ? { ...b, username: p.username || null, displayName: p.displayName || null, avatar: b.avatar || p.avatarImageUrl || null } : b;
    });
  }, [ranked, names.data]);
  return { builders, isLoading: q.isLoading, refetch: q.refetch };
}

function useShippedColor() {
  const { accent, theme } = useAppTheme();
  if (theme === "system" || theme === "minimal") return "rgb(228,228,231)";
  return `rgb(${accent[0]},${accent[1]},${accent[2]})`;
}

function useMyWallet(): string | null {
  const user = useUser() as any;
  const w: string = user?.walletAddress || user?.address || "";
  return w ? w.toLowerCase() : null;
}

function name(b: TopBuilder) {
  return personName({ username: b.username }, '') || personName(b);
}

function pinFor(builders: TopBuilder[], me: string | null) {
  if (!me) return null;
  const i = builders.findIndex((b) => b.wallet === me);
  if (i >= 0 && i < SHOWN) return null;
  const mine = i >= 0 ? builders[i] : null;
  const target = i > 0 ? builders[i - 1] : builders[Math.min(SHOWN, builders.length) - 1];
  const points = mine?.points ?? 0;
  return { rank: i >= 0 ? i + 1 : null, points, target, gap: target ? Math.max(1, target.points - points + 1) : null };
}

/** Shared between the card and the pin so both read one ranking. */
const PeriodContext = React.createContext<[BuilderPeriod, (p: BuilderPeriod) => void]>(["month", () => {}]);
export function TopBuildersProvider({ children }: { children: React.ReactNode }) {
  const state = useState<BuilderPeriod>("month");
  return <PeriodContext.Provider value={state}>{children}</PeriodContext.Provider>;
}

// Memoised, with one shared toggle: a tap on one row used to rebuild every row
// on the board, each formatting its exact score whether it showed it or not.
const Row = memo(function Row({ b, rank, max, open, onToggle }: { b: TopBuilder; rank: number; max: number; open: boolean; onToggle: (wallet: string) => void }) {
  const { t } = useTranslation();
  // exact-number: the expanded leaderboard row shows the full score.
  const exactScore = open ? b.points.toLocaleString() : "";
  const shippedColor = useShippedColor();
  const { showUserProfile } = useUserProfileSheet();
  const pct = (n: number) => `${(n / b.points) * 100}%` as const;
  return (
    <Pressable onPress={() => onToggle(b.wallet)} style={({ pressed }) => [styles.row, pressed && styles.rowPressed]} accessibilityRole="button" accessibilityState={{ expanded: open }}>
      <Text style={styles.rank}>{rank}</Text>
      <Avatar uri={b.avatar ? getAvatarUrl(b.avatar) : undefined} size={30} name={name(b)} />
      <View style={styles.mid}>
        <View style={styles.topLine}>
          <View style={styles.nameWrap}>
            <Text style={styles.name} numberOfLines={1}>{name(b)}</Text>
            {!!b.username && <AccountBadge lookupId={b.wallet} size={13} lineHeight={18} />}
          </View>
          <Text style={styles.points}>{open ? exactScore : formatCount(b.points)}</Text>
        </View>
        <View style={[styles.bar, { width: `${Math.max(12, (b.points / max) * 100)}%` }]}>
          <View style={{ width: pct(b.shippedPoints), backgroundColor: shippedColor }} />
          <View style={{ width: pct(b.votePoints), backgroundColor: VOTES_COLOR }} />
          <View style={{ width: pct(b.commentPoints), backgroundColor: COMMENTS_COLOR }} />
        </View>
        {open && (
          <View style={styles.openRow}>
            <Text style={styles.breakdown}>
              {t("features.topBuilders.splitBreakdown", {
                shipped: b.shipped, sp: b.shippedPoints, votes: b.votes, vp: b.votePoints, comments: b.comments, replies: b.replies,
                cp: b.commentPoints - b.replies * REPLY_POINTS, rp: b.replies * REPLY_POINTS,
              })}
            </Text>
            <Pressable onPress={() => showUserProfile(b.wallet)} onLongPress={() => holdPerson({ address: b.wallet }, () => showUserProfile(b.wallet))} style={styles.profileBtn} hitSlop={6}>
              <Text style={styles.profileBtnText}>{t("features.topBuilders.viewProfile", "View profile")}</Text>
            </Pressable>
          </View>
        )}
      </View>
    </Pressable>
  );
});

/** compact: the Prompts tab version, top 3 with a "Show all N builders" button (20 more per tap). */
export function TopBuildersCard({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const base = compact ? 3 : SHOWN;
  const [visible, setVisible] = useState(base);
  const { skin, theme } = useAppTheme();
  const { flat: boxless } = useFlatStyles();
  // Scroller: 8pt corners, and the pick is filled on an inner view because the
  // theme paints a pressable's own fill.
  const flat = theme === "scroller" ? skin : null;
  const shippedColor = useShippedColor();
  const [period, setPeriod] = React.useContext(PeriodContext);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const { builders, isLoading } = useTopBuilders(period);
  const toggleRow = useCallback((wallet: string) => setOpenKey((k) => (k === wallet ? null : wallet)), []);
  // A new month starts empty: keep the card (and its All time switch) up.
  if (!isLoading && builders.length === 0 && period === "all") return null;
  const max = builders[0]?.points ?? 1;
  const limit = Math.max(base, visible);

  return (
    <ThemePanel style={[styles.card, Platform.OS === "android" && skin?.card, boxless]}>
      <View style={styles.head}>
        <View style={styles.title}>
          <ThemeIcon icon="trophy" size={20} />
          <Text style={styles.titleText}>{t("features.topBuilders.title", "Top builders")}</Text>
        </View>
        <View style={[styles.seg, flat && { borderRadius: 8 }]}>
          {(["month", "all"] as const).map((p) => (
            <Pressable key={p} onPress={() => { setPeriod(p); setOpenKey(null); setVisible(base); }} style={flat ? null : [styles.segBtn, period === p && styles.segOn]} accessibilityState={{ selected: period === p }}>
              <View style={flat && [styles.segBtn, { borderRadius: 6 }, period === p && { backgroundColor: flat.centre.backgroundColor }]}>
                <Text style={[styles.segText, period === p && (flat ? { color: flat.centreIcon } : styles.segTextOn)]}>
                  {p === "month" ? t("features.topBuilders.month", "This month") : t("features.topBuilders.allTime", "All time")}
                </Text>
                {period === p && <View pointerEvents="none" style={[styles.segLine, { backgroundColor: flat ? flat.centreIcon : "#0B0B0C" }]} />}
              </View>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={styles.legendRow}>
        <View style={styles.legend}>
          {[[shippedColor, t("features.topBuilders.shipped", "Shipped")], [VOTES_COLOR, t("features.topBuilders.votes", "Votes")], [COMMENTS_COLOR, t("features.topBuilders.comments", "Comments")]].map(([c, l]) => (
            <View key={l} style={styles.legendItem}><View style={[styles.dot, { backgroundColor: c }]} /><Text style={styles.legendText}>{l}</Text></View>
          ))}
        </View>
        <PointsInfo shippedColor={shippedColor} />
      </View>
      {isLoading
        ? [0, 1, 2, 3].map((i) => <View key={i} style={styles.skeleton} />)
        : builders.slice(0, limit).map((b, i) => (
          <Row key={b.wallet} b={b} rank={i + 1} max={max} open={openKey === b.wallet} onToggle={toggleRow} />
        ))}
      {!isLoading && builders.length === 0 && (
        <Text style={styles.emptyText}>{t("features.topBuilders.join", "Post a prompt that ships to join the board")}</Text>
      )}
      {!isLoading && builders.length > base && (
        <View style={styles.moreRow}>
          {limit < builders.length && (
            <Pressable onPress={() => setVisible(limit + PAGE)} style={styles.moreBtn} hitSlop={6} accessibilityRole="button">
              <Text style={styles.moreText}>
                {limit === base
                  ? t("features.topBuilders.showEveryone", { count: builders.length, n: builders.length })
                  : t("features.topBuilders.showMore", "Show {{n}} more", { n: Math.min(PAGE, builders.length - limit) })}
              </Text>
            </Pressable>
          )}
          {limit > base && (
            <Pressable onPress={() => { setVisible(base); setOpenKey(null); }} style={styles.moreBtn} hitSlop={6} accessibilityRole="button">
              <Text style={styles.moreText}>{t("features.topBuilders.showLess", "Show less")}</Text>
            </Pressable>
          )}
        </View>
      )}
    </ThemePanel>
  );
}

/** "You" pinned above the bottom bar while the Shipped tab is open. */
export function TopBuildersPin({ bottom }: { bottom: number }) {
  const { t } = useTranslation();
  const shippedColor = useShippedColor();
  const [period] = React.useContext(PeriodContext);
  const { builders, isLoading } = useTopBuilders(period);
  const me = useMyWallet();
  const pin = useMemo(() => pinFor(builders, me), [builders, me]);
  if (isLoading || !pin || builders.length === 0) return null;
  const text = pin.gap && pin.target
    ? t("features.topBuilders.gap", "{{n}} pts to pass {{name}}", { n: pin.gap, name: `@${name(pin.target)}` })
    : t("features.topBuilders.join", "Post a prompt that ships to join the board");
  return (
    <View pointerEvents="box-none" style={[styles.pinWrap, { bottom }]}>
      <View style={styles.pin}>
        <Text style={[styles.rank, { width: 30 }]}>{pin.rank ? `#${pin.rank}` : "–"}</Text>
        <View style={styles.mid}>
          <View style={styles.topLine}>
            <Text style={styles.name}>{t("features.topBuilders.you", "You")}</Text>
            <Text style={styles.points}>{t("features.topBuilders.pts", "{{n}} pts", { n: pin.points })}</Text>
          </View>
          <Text style={styles.breakdown} numberOfLines={1}>{text}</Text>
          {pin.target && (
            <View style={styles.pinBar}>
              <View style={{ width: `${Math.min(100, (pin.points / (pin.target.points + 1)) * 100)}%`, height: "100%", backgroundColor: shippedColor }} />
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyText: { color: "#A1A1AA", fontSize: 12.5, textAlign: "center", paddingVertical: 12 },
  moreRow: { flexDirection: "row", justifyContent: "center", gap: 8, marginTop: 6 },
  moreBtn: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.07)" },
  moreText: { color: "#D4D4D8", fontSize: 12 },
  card: { backgroundColor: "#18181B", borderRadius: 16, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { flexDirection: "row", alignItems: "center", gap: 8 },
  titleText: { color: "#FAFAFA", fontSize: 15, fontWeight: "600" },
  seg: { flexDirection: "row", padding: 2, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.07)" },
  segBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  segLine: { position: "absolute", left: 10, right: 10, bottom: 1, height: 2, borderRadius: 1 },
  segOn: { backgroundColor: "#FFFFFF" },
  segText: { color: "#A1A1AA", fontSize: 12 },
  segTextOn: { color: "#0B0B0C" },
  legendRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 8, marginBottom: 4 },
  legend: { flexDirection: "row", gap: 12, flexShrink: 1 },
  infoBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 4, paddingVertical: 2 },
  infoScrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  infoSheet: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 18, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: SHEET_GLASS_FILL_UNBLURRED, borderTopWidth: 1, borderColor: SHEET_GLASS_BORDER },
  infoHandleZone: { alignItems: "center", paddingTop: 10, paddingBottom: 6 },
  infoHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.4)", marginBottom: 12 },
  infoTitle: { color: "#FAFAFA", fontSize: 15, fontWeight: "600", alignSelf: "flex-start" },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7 },
  infoPts: { color: "#FAFAFA", fontSize: 13, fontWeight: "700", width: 52, fontVariant: ["tabular-nums"] },
  infoText: { color: "#D4D4D8", fontSize: 13, flex: 1 },
  infoCap: { color: "#71717A", fontSize: 11.5, marginTop: 6 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  dot: { width: 8, height: 8, borderRadius: 2 },
  legendText: { color: "#A1A1AA", fontSize: 11 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 7, paddingHorizontal: 4, borderRadius: 12 },
  rowPressed: { backgroundColor: "rgba(255,255,255,0.05)" },
  rank: { width: 20, textAlign: "center", color: "#808089", fontSize: 12, fontVariant: ["tabular-nums"], marginTop: 8 },
  mid: { flex: 1, minWidth: 0 },
  topLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  nameWrap: { flexDirection: "row", alignItems: "center", flexShrink: 1 },
  name: { color: "#FAFAFA", fontSize: 13, fontWeight: "600", flexShrink: 1 },
  points: { color: "#FAFAFA", fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"], flexShrink: 0 },
  bar: { flexDirection: "row", height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.1)", marginTop: 5 },
  openRow: { marginTop: 6, gap: 6, alignItems: "flex-start" },
  breakdown: { color: "#A1A1AA", fontSize: 11.5 },
  profileBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.08)" },
  profileBtnText: { color: "#E4E4E7", fontSize: 12 },
  skeleton: { height: 36, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.05)", marginVertical: 4 },
  pinWrap: { position: "absolute", left: 12, right: 12 },
  pin: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(24,24,27,0.96)" },
  pinBar: { height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.1)", marginTop: 5 },
});
