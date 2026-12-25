/**
 * Earned NFTs on the app: the Claim row, the strip shown on a group, post or
 * product, and the NFT market's Earn tab. Port of web
 * src/components/app/earn/EarnNft.tsx.
 */
import React, { useContext, useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, ScrollView, StyleSheet, ActivityIndicator, Linking, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Icon from "../ui/Icon";
import { KitButton, PageEmpty, useKitColors } from "../page/PageKit";
import { NftArt } from "../NftMarket/NftTile";
import { AuthActionsContext } from "../../context/AuthContext";
import { useWalletAddress } from "../../hooks/useCommunityAdmin";
import { ScreenNames } from "../../navigation/ScreenNames";
import { earnNfts, type EarnAction, type EarnNft } from "../../services/earn.service";
import { decodePart } from "../../libs/decode-part";
import { formatCount } from "../../libs/format-count";
import { toastError, toastInfo, toastSuccess } from "../../libs/toast";

type T = ReturnType<typeof useTranslation>["t"];

/** "Join Dog lovers to earn it", or "Like this post…" when you are already on it. */
export function earnHowLine(t: T, e: Pick<EarnNft, "action" | "targetName">, here = false): string {
  const name = here ? "" : e.targetName;
  if (e.action === "jackpot_win") return t("earnNft.howJackpotWin", { name: e.targetName, defaultValue: "Won {{name}}" });
  if (e.action === "jackpot_entry") return t("earnNft.howJackpotEntry", { name: e.targetName, defaultValue: "Played {{name}}" });
  if (e.action === "join_community") {
    return name
      ? t("earnNft.howJoinNamed", { name, defaultValue: "Join {{name}} to earn it" })
      : t("earnNft.howJoin", { defaultValue: "Join this group to earn it" });
  }
  if (e.action === "like_post") {
    return name
      ? t("earnNft.howLikeNamed", { name, defaultValue: "Like \"{{name}}\" to earn it" })
      : t("earnNft.howLike", { defaultValue: "Like this post to earn it" });
  }
  return name
    ? t("earnNft.howBuyNamed", { name, defaultValue: "Buy {{name}} to earn it" })
    : t("earnNft.howBuy", { defaultValue: "Buy this product to earn it" });
}

const leftLine = (t: T, e: EarnNft) =>
  e.left > 0
    ? t("earnNft.left", { left: formatCount(e.left), copies: formatCount(e.copies), defaultValue: "{{left}} of {{copies}} left" })
    : t("earnNft.allTaken", { defaultValue: "All claimed" });

/** Open the group, post or product from its web path. */
function useOpenTarget() {
  const navigation = useNavigation<any>();
  return (link: string) => {
    const path = link.split("?")[0];
    const post = path.match(/\/app\/post\/([^/]+)/);
    if (post) return navigation.navigate(ScreenNames.FeedDetail, { tokenId: post[1] });
    const group = path.match(/\/app\/communities\/([^/]+)/);
    if (group) return navigation.navigate(ScreenNames.CommunityDetail, { slug: decodePart(group[1]) });
    const listing = link.match(/[?&]listing=([^&#]+)/);
    if (listing) return navigation.navigate(ScreenNames.ListingDetail, { listingId: decodePart(listing[1]) });
  };
}

interface RowProps {
  item: EarnNft;
  /** Shown on the group, post or product itself (no "Go" button, shorter line). */
  here?: boolean;
  /** You did the action (null = not known yet). */
  eligible?: boolean | null;
  /** The creator's own list: claimed count + End. */
  owner?: boolean;
  last?: boolean;
  onChanged?: () => void;
}

/** One earned NFT: art, how to earn it, copies left, and the Claim button. */
export function EarnNftRow({ item, here = false, eligible = null, owner = false, last = false, onChanged }: RowProps) {
  const { t } = useTranslation();
  const kit = useKitColors();
  const auth = useContext(AuthActionsContext);
  const openTarget = useOpenTarget();
  const me = (useWalletAddress() ?? "").toLowerCase();
  const [busy, setBusy] = useState(false);
  const claim = item.claim;
  const mine = !!me && item.creator === me;

  const doClaim = async () => {
    if (!me) { auth?.requireAuth(() => {}); return; }
    if (busy) return;
    setBusy(true);
    try {
      const res = await earnNfts.claim(item.id, me);
      if (res.status === "minted") toastSuccess(t("earnNft.claimedToast", { name: item.name, defaultValue: "\"{{name}}\" is in your wallet" }));
      else if (res.status === "pending") toastInfo(t("earnNft.sendingToast", { defaultValue: "Sending it to your wallet. This takes a few seconds." }));
      else if (res.error) toastError(res.error);
    } catch (e) {
      toastError((e as Error)?.message || t("earnNft.claimFailed", { defaultValue: "Could not claim it. Try again." }));
    } finally {
      setBusy(false);
      onChanged?.();
    }
  };

  const doEnd = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await earnNfts.end(item.id);
      toastSuccess(t("earnNft.ended", { defaultValue: "Stopped giving it out" }));
    } catch (e) {
      toastError((e as Error)?.message || t("earnNft.endFailed", { defaultValue: "Could not stop it. Try again." }));
    } finally {
      setBusy(false);
      onChanged?.();
    }
  };

  let action: React.ReactNode = null;
  if (owner) {
    action = item.status === "open"
      ? <KitButton variant="quiet" label={t("earnNft.end", { defaultValue: "End" })} disabled={busy} onPress={() => void doEnd()} />
      : <Text style={styles.muted}>{t("earnNft.endedLabel", { defaultValue: "Ended" })}</Text>;
  } else if (claim?.status === "minted") {
    action = (
      <KitButton
        variant="quiet"
        label={t("earnNft.claimed", { defaultValue: "Claimed" })}
        icon={<Icon name="Check" size={16} color="rgba(255,255,255,0.85)" />}
        onPress={() => { if (claim.txUrl) void Linking.openURL(claim.txUrl); }}
      />
    );
  } else if (claim?.status === "pending" || busy) {
    action = (
      <KitButton
        variant="quiet"
        disabled
        label={t("earnNft.sending", { defaultValue: "Sending…" })}
        icon={<ActivityIndicator size="small" color="rgba(255,255,255,0.8)" />}
      />
    );
  } else if (mine) {
    action = null;
  } else if (item.left <= 0 || item.status !== "open") {
    action = <KitButton variant="quiet" disabled label={t("earnNft.allTakenShort", { defaultValue: "All gone" })} />;
  } else if (!here && eligible === false && item.targetLink) {
    action = <KitButton variant="quiet" label={t("earnNft.go", { defaultValue: "Go" })} onPress={() => openTarget(item.targetLink)} />;
  } else {
    action = <KitButton label={t("earnNft.claim", { defaultValue: "Claim" })} onPress={() => void doClaim()} />;
  }

  const line = owner || mine
    ? t("earnNft.claimedCount", { claimed: formatCount(item.claimed), copies: formatCount(item.copies), defaultValue: "{{claimed}} of {{copies}} claimed" })
    : claim?.status === "minted"
      ? t("earnNft.inWallet", { defaultValue: "In your wallet" })
      : eligible && item.left > 0
        ? t("earnNft.ready", { defaultValue: "You earned it. Claim it free." })
        : `${earnHowLine(t, item, here)} · ${leftLine(t, item)}`;

  return (
    <View testID={`earn-nft-${item.id}`} style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: kit.hairline }]}>
      <View style={styles.art}>
        {item.image ? <NftArt uri={item.image} width={56} style={StyleSheet.absoluteFill} /> : null}
      </View>
      <View style={styles.mid}>
        <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
        <Text style={styles.line} numberOfLines={2}>{line}</Text>
      </View>
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

function useEligibility(items: EarnNft[], me: string, refreshKey?: unknown, enabled = true) {
  const ids = useMemo(() => items.filter((e) => !e.claim && e.creator !== me && e.left > 0).map((e) => e.id), [items, me]);
  return useQuery({
    queryKey: ["earn-eligible", ids.join(","), me, refreshKey],
    queryFn: () => earnNfts.eligibility(ids, me),
    enabled: enabled && !!me && ids.length > 0,
    staleTime: 10_000,
    // You might like, join or buy while the card is on screen.
    refetchInterval: 20_000,
  });
}

const pendingPoll = (q: { state: { data: unknown } }) =>
  ((q.state.data as { items: EarnNft[] } | undefined)?.items.some((e) => e.claim?.status === "pending") ? 4_000 : false);

function Box({ title, children, testID }: { title: string; children: React.ReactNode; testID?: string }) {
  const kit = useKitColors();
  return (
    <View testID={testID} style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={[styles.box, { borderColor: kit.hairline }]}>{children}</View>
    </View>
  );
}

/**
 * Earned NFTs for one group, post or product, shown on it. Renders nothing when
 * the creator has not made one, which is most of the time.
 */
export default function EarnNftStrip({ action, targetId, refreshKey, style, preview }: {
  action: EarnAction;
  targetId: string;
  /** Changes when you join, like or buy, so the line updates at once. */
  refreshKey?: unknown;
  style?: StyleProp<ViewStyle>;
  preview?: { items: EarnNft[]; eligible?: Record<string, boolean> };
}) {
  const { t } = useTranslation();
  const me = (useWalletAddress() ?? "").toLowerCase();
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ["earn-nfts", action, targetId, me],
    queryFn: () => earnNfts.list({ action, targetId }),
    enabled: !preview && !!targetId,
    staleTime: 30_000,
    refetchInterval: pendingPoll,
  });
  const items = preview?.items ?? list.data?.items ?? [];
  const eligible = useEligibility(items, me, refreshKey, !preview);
  useEffect(() => { if (!preview && eligible.isFetched) void eligible.refetch(); }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!items.length) return null;
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["earn-nfts"] });
    void queryClient.invalidateQueries({ queryKey: ["earn-eligible"] });
  };
  const flags = preview?.eligible ?? eligible.data?.items ?? {};
  return (
    <View style={style}>
      <Box title={t("earnNft.stripTitle", { defaultValue: "Earn an NFT" })} testID="earn-strip">
        {items.map((e, i) => (
          <EarnNftRow key={e.id} item={e} here eligible={flags[e.id] ?? null} last={i === items.length - 1} onChanged={refresh} />
        ))}
      </Box>
    </View>
  );
}

/**
 * The NFT market's Earn tab: every earned NFT still given out, the ones you
 * claimed, and the ones you made.
 */
export function EarnTab({ onMake, bottomInset = 120, preview }: {
  onMake: () => void;
  bottomInset?: number;
  preview?: { open: EarnNft[]; claimed?: EarnNft[]; made?: EarnNft[]; eligible?: Record<string, boolean> };
}) {
  const { t } = useTranslation();
  const me = (useWalletAddress() ?? "").toLowerCase();
  const queryClient = useQueryClient();
  const open = useQuery({
    queryKey: ["earn-nfts", "all", me],
    queryFn: () => earnNfts.list({ limit: 60 }),
    enabled: !preview,
    staleTime: 20_000,
    refetchInterval: pendingPoll,
  });
  const claimed = useQuery({ queryKey: ["earn-nfts", "claimed", me], queryFn: earnNfts.claimed, enabled: !preview && !!me, staleTime: 20_000 });
  const made = useQuery({ queryKey: ["earn-nfts", "made", me], queryFn: () => earnNfts.list({ creator: me }), enabled: !preview && !!me, staleTime: 20_000 });
  const openItems = (preview?.open ?? open.data?.items ?? []).filter((e) => e.creator !== me);
  const claimedItems = preview?.claimed ?? claimed.data?.items ?? [];
  const madeItems = preview?.made ?? made.data?.items ?? [];
  const eligibleQ = useEligibility(openItems, me, undefined, !preview);
  const eligible = preview?.eligible ?? eligibleQ.data?.items ?? {};
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["earn-nfts"] });
    void queryClient.invalidateQueries({ queryKey: ["earn-eligible"] });
  };

  const loading = !preview && open.isLoading;
  return (
    <ScrollView contentContainerStyle={[styles.wrap, { paddingBottom: bottomInset }]} testID="earn-tab">
      <View style={styles.introRow}>
        <Text style={styles.intro}>
          {t("earnNft.intro", { defaultValue: "Join a group, like a post or buy a product, then claim the NFT free. We pay the fee." })}
        </Text>
        <KitButton variant="quiet" label={t("earnNft.make", { defaultValue: "Make one" })} onPress={onMake} />
      </View>
      {loading ? (
        <View style={styles.loading}><ActivityIndicator color="rgba(255,255,255,0.6)" /></View>
      ) : openItems.length ? (
        <Box title={t("earnNft.toEarn", { defaultValue: "To earn" })} testID="earn-section-open">
          {openItems.map((e, i) => <EarnNftRow key={e.id} item={e} eligible={eligible[e.id] ?? null} last={i === openItems.length - 1} onChanged={refresh} />)}
        </Box>
      ) : (
        <PageEmpty
          icon="nfts"
          title={t("earnNft.emptyTitle", { defaultValue: "No NFTs to earn yet" })}
          body={t("earnNft.emptyBody", { defaultValue: "Creators give these out for joining their group, liking a post or buying a product." })}
          action={<KitButton label={t("earnNft.make", { defaultValue: "Make one" })} onPress={onMake} />}
        />
      )}
      {claimedItems.length ? (
        <Box title={t("earnNft.yoursClaimed", { defaultValue: "You claimed" })} testID="earn-section-claimed">
          {claimedItems.map((e, i) => <EarnNftRow key={e.id} item={e} last={i === claimedItems.length - 1} onChanged={refresh} />)}
        </Box>
      ) : null}
      {madeItems.length ? (
        <Box title={t("earnNft.youMade", { defaultValue: "You made" })} testID="earn-section-made">
          {madeItems.map((e, i) => <EarnNftRow key={e.id} item={e} owner last={i === madeItems.length - 1} onChanged={refresh} />)}
        </Box>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 16 },
  introRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 4 },
  intro: { flex: 1, minWidth: 0, color: "rgba(255,255,255,0.6)", fontSize: 13, lineHeight: 18 },
  loading: { paddingVertical: 64, alignItems: "center" },
  section: { gap: 8 },
  sectionTitle: { color: "rgba(255,255,255,0.6)", fontSize: 13, fontWeight: "600", paddingHorizontal: 4 },
  box: { borderRadius: 16, borderWidth: 1, backgroundColor: "rgba(255,255,255,0.05)", overflow: "hidden" },
  row: { minHeight: 80, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 12 },
  art: { width: 56, height: 56, borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.06)" },
  mid: { flex: 1, minWidth: 0 },
  name: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  line: { color: "rgba(255,255,255,0.6)", fontSize: 13, lineHeight: 17, marginTop: 2 },
  action: { flexShrink: 0 },
  muted: { color: "rgba(255,255,255,0.55)", fontSize: 13 },
});
