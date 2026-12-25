/**
 * Decentralized Moderation, as one scrolling list: open ban appeals to vote
 * on, posts the community voted down, Public Chat lines voted out and banned
 * accounts with their reason. Used by the Moderation screen and by the Home
 * "Moderate" feed. Same as web src/components/app/moderation/ModerationHub.
 *
 * Voting weight comes from a badge (held tokens), so the App Store build shows
 * the tallies but leaves the vote buttons out (guideline 3.1.1), as it does
 * for Governance.
 */
import { CharCount } from "../ui/CharCount";
import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import FeedCard from "../Home/FeedCard";
import { KitButton, PageEmpty, PageSection, PageTabs, useKitColors } from "../page/PageKit";
import { DeHubRefreshControl } from "../Feed/DeHubRefreshControl";
import { useFeedScrollLifecycle } from "../../hooks/useFeedScrollLifecycle";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { IS_APP_STORE_BUILD } from "../../config/storefront";
import { formatCount } from "../../libs/format-count";
import { storedAvatarSources } from "../../libs/misc";
import { toastError, toastSuccess } from "../../libs/toast";
import { TAB_BAR_CONTENT_INSET } from "../../navigation/tabBarLayout";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import { holdPerson } from "../../libs/item-menu";
import {
  DEFAULT_RULES,
  personName,
  useAppeals,
  useAppealVote,
  useBannedAccounts,
  useDownvotedPosts,
  useFileAppeal,
  useHiddenChatLines,
  useModerationOverview,
  type AppealChoice,
  type BanAppeal,
  type BannedAccount,
  type HiddenChatLine,
  type ModerationOverview,
  type ModerationPerson,
} from "../../libs/moderation";
import { ConfirmTick } from "../ui/ConfirmTick";
import { haptic } from "../../libs/haptics";

const AnimatedFlatList = Animated.FlatList as unknown as typeof FlatList;

export type ModerationTab = "appeals" | "posts" | "chat" | "banned";
export const MODERATION_TABS: ModerationTab[] = ["appeals", "posts", "chat", "banned"];

const INK = "#FFFFFF";
const MUTED = "rgba(255,255,255,0.72)";
const errorText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export function useModerationText() {
  const { t, i18n } = useTranslation();
  const tx = useCallback((key: string, opts?: Record<string, unknown>) => t(`moderationPage.${key}`, opts ?? {}) as string, [t]);
  /** "1.2K votes": the number written short, the word in the right plural. */
  const txn = useCallback((key: "votes" | "voters", count: number) => t(`moderationPage.${key}`, { count, n: formatCount(count) }) as string, [t]);
  return { tx, txn, lang: i18n.language };
}

function formatDay(iso: string | null | undefined, lang: string) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return iso.slice(0, 10);
  }
}

function formatUntil(iso: string, lang: string) {
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return formatDay(iso, lang);
  const hours = Math.max(1, Math.round(ms / 3_600_000));
  try {
    const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
    return hours >= 48 ? rtf.format(Math.round(hours / 24), "day") : rtf.format(hours, "hour");
  } catch {
    return formatDay(iso, lang);
  }
}

function PersonLine({ person, meta }: { person: ModerationPerson; meta?: string }) {
  const { showUserProfile } = useUserProfileSheet();
  const name = personName(person);
  return (
    <Pressable
      onPress={() => showUserProfile(person.username || person.address)}
      onLongPress={() => holdPerson(person, () => showUserProfile(person.username || person.address))}
      accessibilityRole="button"
      accessibilityLabel={name}
      style={({ pressed }) => [styles.person, { opacity: pressed ? 0.85 : 1 }]}
    >
      <Avatar {...storedAvatarSources(person.avatarImageUrl, person.address, 40)} size={40} name={name.replace("@", "")} />
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={styles.name}>{name}</Text>
        {meta ? <Text numberOfLines={1} style={styles.meta}>{meta}</Text> : null}
      </View>
    </Pressable>
  );
}

function Row({ children, testID }: { children: React.ReactNode; testID?: string }) {
  const c = useKitColors();
  return (
    <View testID={testID} style={[styles.row, { backgroundColor: c.chipBg, borderColor: c.hairline }]}>
      {children}
    </View>
  );
}

function ReasonLine({ reason }: { reason: string }) {
  const { tx } = useModerationText();
  return (
    <Text style={styles.body}>
      <Text style={styles.strong}>{tx("reason")}: </Text>
      <Text style={{ color: MUTED }}>{reason?.trim() || tx("noReason")}</Text>
    </Text>
  );
}

function TallyBar({ appeal }: { appeal: BanAppeal }) {
  const { tx, txn } = useModerationText();
  const c = useKitColors();
  const { unbanWeight, keepWeight, unbanVoters, keepVoters } = appeal.tally;
  const total = unbanWeight + keepWeight;
  // No votes yet: an empty bar with "0 votes, 0 people" twice says nothing.
  if (!total) return null;
  const pct = Math.round((unbanWeight / total) * 100);
  return (
    <View style={{ marginTop: 12 }} testID="appeal-tally">
      <View style={[styles.track, { backgroundColor: c.hairline }]}>
        <View style={{ width: `${pct}%`, height: "100%", backgroundColor: c.flat ? INK : c.activeBg }} />
      </View>
      <View style={styles.tallyRow}>
        <Text style={styles.small}>
          <Text style={styles.smallStrong}>{tx("unban")}</Text> · {txn("votes", unbanWeight)} · {txn("voters", unbanVoters)}
        </Text>
        <Text style={[styles.small, { textAlign: "right" }]}>
          <Text style={styles.smallStrong}>{tx("keep")}</Text> · {txn("votes", keepWeight)} · {txn("voters", keepVoters)}
        </Text>
      </View>
    </View>
  );
}

function VoteChip({ label, active, cheer, disabled, onPress }: { label: string; active: boolean; cheer: number; disabled?: boolean; onPress: () => void }) {
  const c = useKitColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      style={({ pressed }) => ({ flex: 1, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 })}
    >
      <View style={[styles.voteChip, { backgroundColor: active ? c.activeBg : c.chipBg, borderColor: c.hairline, borderWidth: active ? 0 : 1 }]}>
        {active ? <ConfirmTick cheer={cheer} sparks={false} color={c.activeInk} /> : null}
        <Text numberOfLines={1} style={[styles.voteLabel, { color: active ? c.activeInk : c.chipInk }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

function AppealCard({ appeal, overview }: { appeal: BanAppeal; overview?: ModerationOverview }) {
  const { tx, lang } = useModerationText();
  const user = useUser();
  const { requireAuth } = useAuthActions();
  const vote = useAppealVote();
  const mine = appeal.myVote;
  const [cheer, setCheer] = useState(0);
  const me = overview?.me ?? null;
  const rules = overview?.rules ?? DEFAULT_RULES;
  const isOpen = appeal.status === "open";
  const isOwn = !!me && me.appeal?.id === appeal.id;

  const cast = (choice: AppealChoice) => {
    if (!user) {
      requireAuth(() => undefined);
      return;
    }
    if (vote.isPending) return;
    haptic.tap();
    setCheer((taps) => taps + 1);
    const next = mine === choice ? null : choice;
    vote.mutate(
      { id: appeal.id, choice: next, weight: me?.weight ?? 1 },
      {
        onError: (err) => {
          toastError(errorText(err, tx("voteFailed")));
        },
      },
    );
  };

  const statusLine = isOpen
    ? tx("endsIn", { time: formatUntil(appeal.closesAt, lang) })
    : appeal.status === "passed"
      ? tx("endedPassed")
      : appeal.status === "failed"
        ? tx("endedFailed")
        : tx("endedVoid");

  return (
    <Row testID={`appeal-card-${appeal.id}`}>
      <PersonLine person={appeal.user} meta={appeal.bannedAt ? tx("bannedOn", { date: formatDay(appeal.bannedAt, lang) }) : undefined} />
      <ReasonLine reason={appeal.banReason} />
      <Text style={[styles.strong, { marginTop: 8 }]}>{tx("theyWrite")}</Text>
      <Text style={[styles.body, { marginTop: 2, color: MUTED }]}>{appeal.statement}</Text>
      <TallyBar appeal={appeal} />
      <Text style={[styles.small, { marginTop: 8 }]}>
        {statusLine}
        {isOpen ? ` · ${tx("quorumNote", { count: rules.quorumVoters })}` : ""}
      </Text>
      {isOpen && !isOwn && !IS_APP_STORE_BUILD ? (
        <View style={{ marginTop: 12 }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {(["unban", "keep"] as AppealChoice[]).map((choice) => (
              <VoteChip
                key={choice}
                label={tx(choice)}
                active={mine === choice}
                cheer={cheer}
                disabled={!!user && !!me && !me.canVote}
                onPress={() => cast(choice)}
              />
            ))}
          </View>
        </View>
      ) : null}
    </Row>
  );
}

function ChatLineRow({ line }: { line: HiddenChatLine }) {
  const { tx, lang } = useModerationText();
  return (
    <Row>
      <PersonLine person={line.author} meta={line.hiddenAt ? formatDay(line.hiddenAt, lang) : undefined} />
      <Text style={[styles.body, { color: line.content ? INK : MUTED, fontSize: 14 }]}>{line.content || tx("mediaLine")}</Text>
      <Text style={[styles.small, { marginTop: 8 }]}>{tx("hiddenBy", { n: formatCount(line.downvotes) })}</Text>
    </Row>
  );
}

const STATUS_KEY = { open: "appealStatusOpen", passed: "appealStatusPassed", failed: "appealStatusFailed", void: "appealStatusVoid" } as const;

function BannedRow({ account }: { account: BannedAccount }) {
  const { tx, lang } = useModerationText();
  const c = useKitColors();
  const open = account.appeal?.status === "open";
  return (
    <Row>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <PersonLine person={account} meta={account.bannedAt ? tx("bannedOn", { date: formatDay(account.bannedAt, lang) }) : undefined} />
        </View>
        {account.appeal ? (
          <View style={[styles.statusChip, { backgroundColor: open ? c.activeBg : c.chipBg }]}>
            <Text numberOfLines={1} style={[styles.statusLabel, { color: open ? c.activeInk : c.chipInk }]}>{tx(STATUS_KEY[account.appeal.status])}</Text>
          </View>
        ) : null}
      </View>
      <ReasonLine reason={account.reason} />
    </Row>
  );
}

/** Shown only to a banned viewer: their reason and the appeal box. */
function YourBan({ overview }: { overview: ModerationOverview }) {
  const { tx, lang } = useModerationText();
  const c = useKitColors();
  const me = overview.me!;
  const rules = overview.rules ?? DEFAULT_RULES;
  const [text, setText] = useState("");
  const file = useFileAppeal();
  const tooShort = text.trim().length < rules.minChars;

  const send = () => {
    if (tooShort) {
      toastError(tx("appealTooShort", { count: rules.minChars }));
      return;
    }
    file.mutate(text.trim(), {
      onSuccess: () => {
        setText("");
        toastSuccess(tx("appealSent"));
      },
      onError: (err) => toastError(errorText(err, tx("appealFailed"))),
    });
  };

  return (
    <PageSection title={tx("youAreBanned")}>
      <ReasonLine reason={me.banReason ?? ""} />
      {me.appeal?.status === "open" ? (
        <Text style={[styles.strong, { marginTop: 12 }]}>{tx("appealWaiting")}</Text>
      ) : me.canAppeal ? (
        <View style={{ marginTop: 12 }}>
          <Text style={[styles.strong, { fontSize: 14 }]}>{tx("appealTitle")}</Text>
          <Text style={[styles.body, { marginTop: 2, color: MUTED }]}>{tx("appealHint", { hours: rules.voteHours })}</Text>
          <TextInput
            testID="moderation-appeal-input"
            value={text}
            onChangeText={setText}
            maxLength={rules.maxChars}
            multiline
            placeholder={tx("appealPlaceholder")}
            placeholderTextColor="rgba(255,255,255,0.45)"
            style={[styles.input, { backgroundColor: c.chipBg, borderColor: c.hairline }]}
          />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8, gap: 12 }}>
            <CharCount style={styles.small} length={text.trim().length} max={rules.maxChars} />
            <KitButton label={tx("appealSend")} onPress={send} disabled={file.isPending || tooShort} />
          </View>
        </View>
      ) : me.nextAppealAt ? (
        <Text style={[styles.body, { marginTop: 12, color: MUTED }]}>{tx("appealRetryAt", { date: formatDay(me.nextAppealAt, lang) })}</Text>
      ) : null}
    </PageSection>
  );
}

function Counts({ counts, onPick }: { counts?: ModerationOverview["counts"]; onPick: (t: ModerationTab) => void }) {
  const { tx } = useModerationText();
  const c = useKitColors();
  const cells: { tab: ModerationTab; label: string; value?: number }[] = [
    { tab: "appeals", label: tx("countAppeals"), value: counts?.openAppeals },
    { tab: "posts", label: tx("countPosts"), value: counts?.posts },
    { tab: "chat", label: tx("countChat"), value: counts?.chat },
    { tab: "banned", label: tx("countBanned"), value: counts?.banned },
  ];
  return (
    <View style={styles.counts}>
      {cells.map((cell) => (
        <Pressable key={cell.tab} onPress={() => onPick(cell.tab)} accessibilityRole="button" style={({ pressed }) => ({ width: "48.5%", opacity: pressed ? 0.85 : 1 })}>
          <View style={[styles.countCell, { backgroundColor: c.chipBg, borderColor: c.hairline }]}>
            <Text style={styles.countValue}>{cell.value == null ? "–" : formatCount(cell.value)}</Text>
            <Text numberOfLines={1} style={styles.small}>{cell.label}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

function Rules({ overview }: { overview?: ModerationOverview }) {
  const { tx } = useModerationText();
  const c = useKitColors();
  const r = overview?.rules ?? DEFAULT_RULES;
  const lines = [
    tx("rulePosts", { count: r.minBuryingAccounts }),
    tx("ruleChat", { count: r.chatDownvotesToHide, days: r.chatMuteDays }),
    tx("ruleAppeal", { hours: r.voteHours }),
    tx("ruleWeight"),
    tx("rulePass", { count: r.quorumVoters }),
    tx("ruleRetry", { days: r.retryDays }),
    tx("rulePrivacy"),
  ];
  return (
    <PageSection title={tx("rulesTitle")}>
      {lines.map((line, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 8, marginTop: i ? 8 : 0 }}>
          <View style={[styles.dot, { backgroundColor: c.flat ? INK : c.activeBg }]} />
          <Text style={[styles.body, { flex: 1, marginTop: 0, color: MUTED }]}>{line}</Text>
        </View>
      ))}
    </PageSection>
  );
}

type ListRow =
  | { kind: "appeal"; key: string; appeal: BanAppeal }
  | { kind: "post"; key: string; post: Record<string, unknown> }
  | { kind: "chat"; key: string; line: HiddenChatLine }
  | { kind: "banned"; key: string; account: BannedAccount };

/**
 * The whole hub as one list. `page` adds the intro, counts, the banned
 * viewer's appeal box and the rules (the Moderation screen); without it the
 * list is just the tabs and their rows (the Home "Moderate" feed).
 */
export function ModerationList({
  page,
  initialTab = "appeals",
  topInset = 0,
  header,
  footer,
  scrollHandler,
  onScrollBegin,
  onScrollEnd,
  active = true,
}: {
  page?: boolean;
  initialTab?: ModerationTab;
  topInset?: number;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  scrollHandler?: any;
  onScrollBegin?: () => void;
  onScrollEnd?: () => void;
  active?: boolean;
}) {
  const { tx } = useModerationText();
  const user = useUser();
  const overview = useModerationOverview(!!user);
  const [tab, setTab] = useState<ModerationTab>(MODERATION_TABS.includes(initialTab) ? initialTab : "appeals");
  const [which, setWhich] = useState<"open" | "closed">("open");
  const lifecycle = useFeedScrollLifecycle(onScrollBegin, onScrollEnd, active);

  const appeals = useAppeals(which, tab === "appeals");
  const posts = useDownvotedPosts(tab === "posts");
  const chat = useHiddenChatLines(tab === "chat");
  const banned = useBannedAccounts(tab === "banned");
  const q = tab === "appeals" ? appeals : tab === "posts" ? posts : tab === "chat" ? chat : banned;

  const rows = useMemo<ListRow[]>(() => {
    const items = (q.data?.pages ?? []).flatMap((p) => p.items as unknown[]);
    if (tab === "appeals") return (items as BanAppeal[]).map((a) => ({ kind: "appeal", key: `a-${a.id}`, appeal: a }));
    if (tab === "posts") return (items as Record<string, unknown>[]).map((p) => ({ kind: "post", key: `p-${String(p.tokenId ?? p._id ?? "")}`, post: p }));
    if (tab === "chat") return (items as HiddenChatLine[]).map((l) => ({ kind: "chat", key: `c-${l.id}`, line: l }));
    return (items as BannedAccount[]).map((b) => ({ kind: "banned", key: `b-${b.address}`, account: b }));
  }, [q.data, tab]);

  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([overview.refetch(), q.refetch()]);
    } finally {
      setRefreshing(false);
    }
  };

  const ov = overview.data;
  const listHeader = (
    <View>
      {header}
      {page ? (
        <>
          <PageSection>
            <Text style={[styles.heading]}>{tx("heading")}</Text>
            <Text style={[styles.body, { color: MUTED, marginTop: 4 }]}>{tx("intro")}</Text>
            <Counts counts={ov?.counts} onPick={setTab} />
          </PageSection>
          {ov?.me?.isBanned ? <YourBan overview={ov} /> : null}
        </>
      ) : null}
      <PageTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "appeals", label: tx("tabAppeals"), count: ov?.counts.openAppeals || undefined },
          { id: "posts", label: tx("tabPosts") },
          { id: "chat", label: tx("tabChat") },
          { id: "banned", label: tx("tabBanned") },
        ]}
      />
      {tab === "appeals" ? (
        <PageTabs
          size="sm"
          value={which}
          onChange={setWhich}
          tabs={[
            { id: "open", label: tx("open") },
            { id: "closed", label: tx("closed") },
          ]}
        />
      ) : null}
      {/* Who can vote, said once above the list instead of on every card. */}
      {tab === "appeals" && which === "open" && rows.length > 0 && !IS_APP_STORE_BUILD && (!user || ov?.me) ? (
        <Text style={[styles.small, { paddingHorizontal: 12 }]}>
          {!user ? tx("signInToVote") : ov?.me?.canVote ? tx("yourVote", { count: ov.me.weight }) : tx("needBadge")}
        </Text>
      ) : null}
    </View>
  );

  const empty = q.isLoading ? (
    <View style={{ paddingVertical: 48, alignItems: "center" }}>
      <ActivityIndicator color={INK} />
    </View>
  ) : q.isError ? (
    <PageEmpty title={tx("loadFailed")} action={<KitButton variant="quiet" label={tx("retry")} onPress={() => void q.refetch()} />} />
  ) : tab === "appeals" ? (
    <PageEmpty icon="moderation" title={which === "open" ? tx("noAppealsTitle") : tx("noClosedTitle")} body={which === "open" ? tx("noAppealsBody") : undefined} />
  ) : tab === "posts" ? (
    <PageEmpty icon="moderation" title={tx("noPostsTitle")} body={tx("noPostsBody")} />
  ) : tab === "chat" ? (
    <PageEmpty icon="messages" title={tx("noChatTitle")} body={tx("noChatBody")} />
  ) : (
    <PageEmpty icon="moderation" title={tx("noBannedTitle")} />
  );

  const listFooter = (
    <View style={{ paddingBottom: TAB_BAR_CONTENT_INSET }}>
      {q.isFetchingNextPage ? <ActivityIndicator style={{ marginVertical: 16 }} color={INK} /> : null}
      {page ? <Rules overview={ov} /> : null}
      {footer}
    </View>
  );

  return (
    <AnimatedFlatList
      testID={page ? "moderation-screen-list" : "moderate-feed"}
      data={rows}
      keyExtractor={(r: ListRow) => r.key}
      renderItem={({ item }: { item: ListRow }) =>
        item.kind === "appeal" ? (
          <View style={styles.cell}><AppealCard appeal={item.appeal} overview={ov} /></View>
        ) : item.kind === "post" ? (
          <View style={styles.postCell}><FeedCard item={item.post as unknown as UnifiedFeedItem} /></View>
        ) : item.kind === "chat" ? (
          <View style={styles.cell}><ChatLineRow line={item.line} /></View>
        ) : (
          <View style={styles.cell}><BannedRow account={item.account} /></View>
        )
      }
      ListHeaderComponent={listHeader}
      ListEmptyComponent={empty}
      ListFooterComponent={listFooter}
      onEndReached={q.hasNextPage && !q.isFetchingNextPage ? () => void q.fetchNextPage() : undefined}
      onEndReachedThreshold={0.6}
      contentContainerStyle={{ paddingTop: topInset }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      onScroll={scrollHandler}
      onScrollBeginDrag={lifecycle.begin}
      onScrollEndDrag={lifecycle.endDrag}
      onMomentumScrollBegin={lifecycle.momentumBegin}
      onMomentumScrollEnd={lifecycle.momentumEnd}
      scrollEventThrottle={scrollHandler ? 16 : 24}
      refreshControl={<DeHubRefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={INK} progressViewOffset={topInset} />}
    />
  );
}

const styles = StyleSheet.create({
  cell: { paddingHorizontal: 12, paddingBottom: 12 },
  postCell: { paddingBottom: 12 },
  row: { borderRadius: 12, padding: 12, borderWidth: StyleSheet.hairlineWidth },
  person: { flexDirection: "row", alignItems: "center", gap: 12, minWidth: 0 },
  name: { fontSize: 14, fontWeight: "600", color: INK },
  meta: { fontSize: 12, color: MUTED, marginTop: 2 },
  heading: { fontSize: 18, fontWeight: "700", color: INK, lineHeight: 24 },
  body: { fontSize: 13, lineHeight: 18, color: INK, marginTop: 8 },
  strong: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: INK },
  small: { fontSize: 12, lineHeight: 16, color: MUTED },
  smallStrong: { fontWeight: "600", color: INK },
  track: { height: 8, borderRadius: 4, overflow: "hidden", flexDirection: "row" },
  tallyRow: { flexDirection: "row", justifyContent: "space-between", gap: 12, marginTop: 6 },
  voteChip: { height: 40, flexDirection: "row", gap: 6, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  voteLabel: { fontSize: 14, fontWeight: "600" },
  statusChip: { borderRadius: 8, paddingHorizontal: 10, height: 28, justifyContent: "center", flexShrink: 0 },
  statusLabel: { fontSize: 12, fontWeight: "600" },
  input: { marginTop: 8, minHeight: 96, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, lineHeight: 20, color: INK, textAlignVertical: "top" },
  counts: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8, marginTop: 12 },
  countCell: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, borderWidth: StyleSheet.hairlineWidth },
  countValue: { fontSize: 18, fontWeight: "700", color: INK, lineHeight: 22 },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 6 },
});
