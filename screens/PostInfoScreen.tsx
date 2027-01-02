import { shownVisibility } from "../libs/post-visibility";
import { tokenLabel } from '../libs/token-label';
import { stripSoundtrackTag } from '../libs/parseSoundtrack';
/**
 * PostInfoScreen
 * ==============
 * Native port of web's /app/post/:id/info. The on-chain block (token id, mint
 * time, transaction, fractions) is one section of the page — a post published
 * off-chain still has a creator, engagement, sales, content and owner
 * controls, so only that one section waits on a mint. The info button used to
 * open the explorer directly, which left unminted posts with nothing but a
 * "mint to unlock" toast.
 */
import WebPurchaseLink from "../components/common/WebPurchaseLink";
import { incomingBook, offerIdFrom, offerNotice, verifiedRows } from "../libs/fraction-offer-status";
import { canOpenOfferPost } from "../libs/fraction-offer-target";
import React, { useEffect, useMemo, useState } from "react";
import { AppState, View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator, Linking, type StyleProp, type ViewStyle } from "react-native";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import { CC_LICENSE_NAMES, CC_LICENSE_URLS, ccLicense, parsePostLicense } from "../libs/post-license";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { formatPostDate, parsePostTimestamp } from "../i18n/post-timestamp";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Icon, { type IconName } from "../components/ui/Icon";
import StatusWord from "../components/ui/StatusWord";
import ScreenHeader from "../components/ScreenHeader";
import ThemePanel from "../components/ui/ThemePanel";
import { KitButton, PageEmpty, ScenePane, useKitColors } from "../components/page/PageKit";
import Avatar from "../components/common/Avatar";
import EditPostModal from "../components/common/EditPostModal";
import { PostStyledText } from "../components/common/PostTextFormatting";
import BuyFractionSheet from "../components/Fractions/BuyFractionSheet";
import SendFractionsSheet, { type SendTarget } from "../components/Fractions/SendFractionsSheet";
import SellFractionsSheet, { type SellTarget } from "../components/Fractions/SellFractionsSheet";
import WholeSaleBanner from "../components/Fractions/WholeSaleBanner";
import MakeOfferSheet, { type OfferTarget } from "../components/Fractions/MakeOfferSheet";
import { fmt } from "../components/Fractions/fractionFormat";
import { fractionImageFor } from "../libs/fractionThumb";
import { publicTipNames } from "../libs/public-tip-names";
import { isAuthorBlocked, useBlockedAuthorsVersion } from "../libs/blocked-authors";
import { deletePost, getTipWall, getNFT, getPpvSalesCount, togglePostVisibility } from "../services/nft.service";
import ConfirmModal from "../components/common/ConfirmModal";
import { markPostDeleted } from "../libs/deleted-posts-store";
import { supabase } from "../services/supabase";
import { useMintExistingPost } from "../hooks/useMintExistingPost";
import MintChainSheet from "../components/common/MintChainSheet";
import { DIGITAL_PURCHASES_ENABLED } from "../config/storefront";
import { useFractionBalance } from "../hooks/useFractionPortfolio";
import {
  DEFAULT_FRACTION_CHAIN,
  TOTAL_FRACTIONS,
  useFractionListings,
  useIncomingFractionOffers,
  type FractionListing,
  fractionTradeAddresses,
} from "../hooks/useFractionMarket";
import { useUser } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { getAvatarUrl, getImageUrl } from "../libs/misc";
import { resolveViewCount } from "../libs/numbers.util";
import { copyToClipboard } from "../libs/clipboard.utils";
import { getTransactionLink, openInApp } from "../libs/links.utils";
import { toastError, toastSuccess } from "../libs/toast";
import { ScreenNames } from "../navigation/ScreenNames";
import { DhbCoin } from "../components/common/DhbCoin";
import TranscriptSection from "../components/Post/TranscriptSection";
import PostReactorsSection from "../components/Post/PostReactorsSection";
import PostEditHistoryLine from "../components/Post/PostEditHistory";
import PostStatsSection, { canReadCreatorEarnings, type StatsPart, type StatsRange } from "../components/Post/stats/PostStatsSection";
import { rangeForDays } from "../libs/reach-sources";
import { usePostStats } from "../components/Post/stats/PostStatsSheet";
import { GlowTabs } from "../components/ui/GlowTabs";
import { setPostStartTime } from "../libs/post-start-time";
import { fractionDistribution, fractionOwnership } from "../libs/fractionOwnership";
import OwnersSection from "../components/Fractions/OwnersSection";
import FractionHistorySheet from "../components/Fractions/FractionHistorySheet";
import { getTokenHolders } from "../libs/token-holders";
import PostNftOffers from "../components/NftMarket/PostNftOffers";
import CollectorPanel, { useEditionSupply } from "../components/Collect/CollectorPanel";
import { ownershipKind } from "../libs/ownership-kind";
import type { EditionChoice } from "../services/nft.service";
import { peekPostDetailSeed, takeWarmRequest } from "../libs/navPrefetch";

import { formatCount } from '../libs/format-count';
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { RouteBusyMark } from "../context/RouteBusyContext";
import SkeletonBlock from "../components/Feed/SkeletonBlock";
import { personName, personHandle } from "../libs/person-name";
import { PersonName } from "../components/common/PersonName";
import { useNamedRows } from "../hooks/usePersonName";
import LoadErrorState from "../components/ui/LoadErrorState";
import { isMissing } from "../libs/missing";

const EXPLORER_NAMES: Record<number, string> = { 8453: "BaseScan", 56: "BscScan" };

/** A card on the painted themes, a plain block with a hairline on System. */
const Panel: React.FC<{ style?: StyleProp<ViewStyle>; children: React.ReactNode }> = ({ style, children }) => {
  const { flat, hairline } = useKitColors();
  return (
    <ThemePanel frost style={[styles.section, style, flat && styles.sectionFlat, flat && { borderColor: hairline }]}>
      {children}
    </ThemePanel>
  );
};

const Section: React.FC<{ title?: string; right?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  right,
  children,
}) => (
  <Panel>
    {!!title && (
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {right}
      </View>
    )}
    {children}
  </Panel>
);

const Stat: React.FC<{ icon: IconName; value: React.ReactNode; label: string }> = ({
  icon,
  value,
  label,
}) => (
  <View style={styles.stat}>
    <Icon name={icon} size={18} color="#FFFFFF" />
    <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
    <Text style={styles.statValue} numberOfLines={1}>{value}</Text>
  </View>
);

function FractionOwnerRows({ holders, editionSupply, onCopy }: {
  holders: ReturnType<typeof fractionOwnership>["holders"];
  editionSupply: number;
  onCopy: (address: string) => void;
}) {
  const { t } = useTranslation();
  const owners = fractionDistribution(useNamedRows(holders), editionSupply);
  return (
    <>
      <View style={styles.distributionBar}>
        {owners.map(({ address, color, width }) => (
          <View key={address} style={{ width, backgroundColor: color }} />
        ))}
      </View>
      {owners.map(h => (
        <View key={h.address} style={styles.holderRow}>
          <View style={[styles.ownerMarker, { backgroundColor: h.color }]} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.value} numberOfLines={1}>{h.name}</Text>
            <Text style={styles.muted}>
              {h.balance}/{editionSupply}
              {t("copy.854cbbb4f34f", { defaultValue: " fractions (" })}
              {h.percentage}%)
            </Text>
          </View>
          <Pressable
            hitSlop={8}
            onPress={() => onCopy(h.address)}
            accessibilityLabel={t("copy.7614c65db3bf", { defaultValue: "Copy wallet address" })}
          >
            <Icon name="Copy" size={16} color="rgba(255,255,255,0.6)" />
          </Pressable>
        </View>
      ))}
    </>
  );
}

export default function PostInfoScreen() {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const [historyOpen, setHistoryOpen] = useState(false);
  const route = useRoute<any>();
  const tokenId = String(route.params?.tokenId ?? route.params?.postId ?? "");
  const queryClient = useQueryClient();
  const user = useUser();
  const { showUserProfile } = useUserProfileSheet();
  const { mint, isMinting } = useMintExistingPost();

  const [editing, setEditing] = useState(false);
  // Owner only: Post Info is split into tabs; one date range across them.
  const fromOffer = route.params?.tab === "ownership";
  // The Converter's Mint link comes straight to the sheet.
  const toMint = route.params?.mint === true;
  const [infoTab, setInfoTab] = useState<StatsPart | "ownership">(fromOffer || toMint ? "ownership" : "overview");
  useEffect(() => {
    setInfoTab(fromOffer || toMint ? "ownership" : "overview");
  }, [fromOffer, toMint, route.params]);
  const [statsRange, setStatsRange] = useState<StatsRange>("30");
  // 24 hours is Reach-only and Custom is Reach and Overview; Earnings counts
  // in fixed windows.
  const shownRange: StatsRange = infoTab === "reach"
    ? statsRange
    : infoTab === "overview" && statsRange !== "24h" ? statsRange : rangeForDays(statsRange);
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [buying, setBuying] = useState<FractionListing | null>(null);
  const [selling, setSelling] = useState<SellTarget | null>(null);
  const [sending, setSending] = useState<SendTarget | null>(null);
  const [offering, setOffering] = useState<OfferTarget | null>(null);

  // Paint the post the tapped card already had (or the last copy on disk)
  // on the first frame; the full read only fills in what the card lacked.
  // Waiting on it here was the whole page sitting on a loader.
  const viewer = (user?.address || user?.walletAddress || "").toLowerCase();
  const offerId = offerIdFrom(route.params);
  const postKey = fromOffer ? ["post-info", tokenId, "offer", viewer, offerId, route.params?.offerEntry] : ["post-info", tokenId];
  const { data: result, isLoading, isPlaceholderData, isFetchedAfterMount, isError, error, refetch } = useQuery({
    queryKey: postKey,
    queryFn: async () => {
      const response = fromOffer ? await getNFT(tokenId) : await takeWarmRequest(`info:${tokenId}`, () => getNFT(tokenId));
      return response.result as any;
    },
    enabled: !!tokenId,
    staleTime: fromOffer ? 0 : 60_000,
    ...(fromOffer && { refetchOnMount: "always" as const }),
    placeholderData: fromOffer ? undefined : () => peekPostDetailSeed<any>(tokenId) ?? undefined,
  });

  const minter = String(result?.minter || "");
  const isOwner = result?.isOwner === true || (!!viewer && viewer === minter.toLowerCase());
  const post = fromOffer && (!isFetchedAfterMount || isError || !canOpenOfferPost(result, tokenId, isOwner))
    ? undefined : result;
  const isUnminted = post?.status === "signed";
  const { data: edition } = useEditionSupply(post?.status === "minted" ? tokenId : undefined);
  const ownership = ownershipKind(post, edition);
  const collectible = ownership === "nft";
  const postFractions = ownership === "fraction";
  const editionSupply = TOTAL_FRACTIONS;
  const isMinted = post?.status === "minted";
  const chainId = Number(post?.chainId) || DEFAULT_FRACTION_CHAIN;
  const isPPV = !!(post?.is_ppv || post?.streamInfo?.isPayPerView);
  const ppvPrice = post?.ppv_price ?? post?.streamInfo?.payPerViewAmount;
  const ppvCurrency = post?.ppv_currency || "DHB";
  const ppvUnit = ppvCurrency.toUpperCase() === "DHB" ? <DhbCoin size={15} /> : tokenLabel(ppvCurrency);

  const { data: ppvSales } = useQuery({
    queryKey: ["ppv-sales-count", tokenId],
    queryFn: async () => (await getPpvSalesCount(tokenId)).salesCount ?? 0,
    enabled: !!tokenId && isPPV,
    staleTime: 60_000,
  });

  // Same floor as web: tip_records only has rows a client confirmed, the
  // backend total has the rest — show whichever is higher.
  const { data: recordedTips = 0 } = useQuery({
    queryKey: ["post-tips", tokenId],
    queryFn: async () => {
      const { data, error } = await supabase.from("tip_records").select("amount").eq("token_id", tokenId).is("comment_id", null);
      return error || !data ? 0 : data.reduce((sum: number, r: any) => sum + Number(r.amount), 0);
    },
    enabled: !!tokenId && (!fromOffer || !!post),
    staleTime: 120_000,
  });

  const tipViewer = user?.address || user?.walletAddress;
  const showTipNames = DIGITAL_PURCHASES_ENABLED && !!tokenId && !!tipViewer && !!post && !isOwner &&
    !fromOffer && !isPlaceholderData && !isError && !post.commentsDisabled && !post.minterUser?.hideBadgeAndBalance;
  const tipMessages = useQuery({
    queryKey: ["tip-wall", tokenId, tipViewer ?? ""],
    queryFn: () => getTipWall(tokenId, tipViewer),
    enabled: showTipNames,
    staleTime: 30_000,
    retry: false,
  });
  useBlockedAuthorsVersion();
  const tipNames = showTipNames && tipMessages.isSuccess && !tipMessages.isPlaceholderData
    ? publicTipNames(tipMessages.data, isAuthorBlocked) : [];

  const asks = useFractionListings(isMinted && postFractions ? tokenId : undefined, fromOffer);
  const listings = (fromOffer ? verifiedRows(asks) : asks.data) ?? [];
  const bids = useIncomingFractionOffers(
    fromOffer && isMinted && postFractions && DIGITAL_PURCHASES_ENABLED ? tokenId : undefined, viewer, offerId,
  );
  const verified = verifiedRows(bids);
  const { offers, state } = incomingBook(verified ?? [], tokenId, viewer, offerId);
  const notice = fromOffer && !bids.isFetching ? offerNotice(verified ? state : "error", t) : null;
  const { data: myBalance } = useFractionBalance(isMinted && postFractions ? tokenId : undefined, chainId);
  // Recheck on each visit since another wallet may have claimed.
  const { data: holderRows = [], isFetching: loadingHolders, isError: holdersFailed } = useQuery({
    queryKey: ["token-holders", tokenId, chainId],
    enabled: isMinted && postFractions && tokenId != null,
    staleTime: 0,
    // A slow chain node used to hold this row on "Loading" for ages: give
    // it ten seconds, then say the owners are unavailable.
    retry: 0,
    queryFn: () =>
      Promise.race([
        fractionTradeAddresses(tokenId!).then((traders) => getTokenHolders(tokenId!, chainId, [post?.minter, ...traders])),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("holders timeout")), 10_000)),
      ]),
  });
  const { holders, coverage } = fractionOwnership(holdersFailed ? [] : holderRows, editionSupply);

  const categories: string[] = useMemo(
    () => (Array.isArray(post?.category) ? post.category : post?.category ? [post.category] : []),
    [post?.category],
  );

  const copy = (text: string) => {
    copyToClipboard(text);
    toastSuccess(t("postInfo.copied"));
  };

  const [mintSheet, setMintSheet] = useState(false);
  useEffect(() => {
    if (!isOwner || !isUnminted || !mintSheet) return;
    // Returning from a wallet can precede its callback. Only read the post.
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void refetch({ cancelRefetch: false });
    });
    return () => subscription.remove();
  }, [isOwner, isUnminted, mintSheet, refetch]);
  const openMint = toMint && isOwner && isUnminted && DIGITAL_PURCHASES_ENABLED;
  useEffect(() => {
    if (openMint) setMintSheet(true);
  }, [openMint]);
  const handleMint = async (chosenChainId: number, edition?: EditionChoice) => {
    if (!post?.tokenId) return;
    const ok = await mint(Number(post.tokenId), chainId, chosenChainId, edition);
    if (ok) {
      setMintSheet(false);
      await refetch();
      queryClient.invalidateQueries({ queryKey: ["single-post", tokenId] });
    }
  };

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const handleDelete = async () => {
    if (deleting || !tokenId) return;
    setDeleting(true);
    try {
      await deletePost(tokenId);
      await markPostDeleted(tokenId);
      void queryClient.invalidateQueries({ queryKey: ["fraction-portfolio"] });
      toastSuccess(t("postOptions.postDeleted"));
      setConfirmDelete(false);
      navigation.goBack();
    } catch (e) {
      toastError((e as { code?: string })?.code === "FRACTION_HOLDERS"
        ? t("postOptions.deleteBlockedHolders")
        : t("postOptions.postDeleteFailed"));
    } finally {
      setDeleting(false);
    }
  };

  const setHidden = async (hidden: boolean) => {
    if (savingVisibility || !!post?.isHidden === hidden) return;
    setSavingVisibility(true);
    try {
      await togglePostVisibility(tokenId, hidden);
      queryClient.setQueryData(postKey, (old: any) => (old ? { ...old, isHidden: hidden } : old));
      toastSuccess(t("postInfo.visibilityUpdated"));
    } catch {
      toastError(t("postInfo.visibilityFailed"));
    } finally {
      setSavingVisibility(false);
    }
  };

  const postSnapshot = {
    title: post?.name || post?.title || undefined,
    imageUrl: post?.imageUrl ? getImageUrl(post.imageUrl) : fractionImageFor(post, 400) || undefined,
    type: post?.postType || undefined,
    creatorAddress: post?.minter || undefined,
    creatorUsername: post?.minterUsername || post?.mintername || undefined,
  };

  // Same query the owner's stats panel reads, so this costs no extra request.
  const { data: ownerStats } = usePostStats(tokenId, isOwner && !!post && !!tokenId);

  if ((isLoading || (fromOffer && !isFetchedAfterMount)) && !post) {
    // Cold open from a link: the page's shape right away, not a loader.
    return (
      <View style={styles.root}>
        <RouteBusyMark />
        <ScreenHeader title={t("postInfo.title")} />
        <ScrollView contentContainerStyle={styles.body} scrollEnabled={false}>
          <PageContentSkeleton count={6} />
        </ScrollView>
      </View>
    );
  }

  if (!post) {
    return (
      <View style={styles.root}>
        <ScreenHeader title={t("postInfo.title")} />
        {isError && !isMissing(error) ? <LoadErrorState art="posts" onRetry={refetch} /> : (
          <PageEmpty icon="posts" title={t("postInfo.notFound")} action={<KitButton label={t("postInfo.goBack")} onPress={() => navigation.goBack()} />} />
        )}
      </View>
    );
  }

  if (post.status === "pending" && !isPlaceholderData) {
    return (
      <View style={styles.root}>
        <ScreenHeader title={t("postInfo.title")} />
        <ScenePane style={styles.processing}>
          <PageContentSkeleton section />
          <Text style={styles.heading}>{t("postInfo.uploadProcessing")}</Text>
          <Text style={[styles.muted, styles.centerText]}>{t("postInfo.processingDesc")}</Text>
          <Text style={[styles.faint, styles.centerText]}>{t("postInfo.processingNote")}</Text>
        </ScenePane>
      </View>
    );
  }

  // The feed copy painted first names these likes/dislikes: read those too
  // rather than flashing 0 until the full post lands.
  const likes = post.totalVotes?.for ?? post.like_count ?? post.likes ?? 0;
  const dislikes = post.totalVotes?.against ?? post.dislike_count ?? post.dislikes ?? 0;
  const views = resolveViewCount(post);
  const comments = post.commentCount ?? post.comment_count ?? 0;
  const likeRatio = likes + dislikes > 0 ? Math.round((likes / (likes + dislikes)) * 100) : 100;
  const postTips = Math.max(recordedTips, Number(post.totalTips) || 0);
  const creatorName = personName({ displayName: post.minterDisplayName, username: post.mintername });
  const isLive = post.postType === "live" || post.isLive !== undefined;
  const showStatsPanel = isOwner && !!tokenId && !isLive;
  const canReadEarnings = DIGITAL_PURCHASES_ENABLED || (
    showStatsPanel && canReadCreatorEarnings(viewer, minter, isPlaceholderData)
  );
  /** Offer links show visitors only Ownership. Other visits keep the full list. */
  const onTab = (...tabs: (StatsPart | "ownership")[]) =>
    showStatsPanel ? tabs.includes(infoTab) : !fromOffer || tabs.includes("ownership");
  const txUrl = post.mintTxHash ? getTransactionLink(chainId, post.mintTxHash) : null;
  const created = parsePostTimestamp(post.createdAt);
  const floor = listings[0];

  return (
    <View style={styles.root}>
      <ScreenHeader title={t("postInfo.title")} />
      <ScrollView contentContainerStyle={styles.body}>
        {showStatsPanel ? (
          <View style={{ gap: 4 }}>
            <GlowTabs<StatsPart | "ownership">
              value={infoTab}
              onChange={setInfoTab}
              tabs={[
                { id: "overview", label: t("postStats.tabOverview") },
                { id: "reach", label: t("postStats.reach") },
                { id: "audience", label: t("postStats.audience") },
                { id: "earnings", label: t("postStats.tabEarnings") },
                { id: "ownership", label: t("postStats.tabOwnership") },
              ]}
            />
            {infoTab === "overview" || infoTab === "earnings" || infoTab === "reach" ? (
              <GlowTabs<StatsRange>
                value={shownRange}
                onChange={setStatsRange}
                tabs={infoTab === "reach" ? [
                  // Reach counts by the hour, so it can say "last 24 hours";
                  // six ranges there, so short labels keep them on one line.
                  { id: "24h", label: t("postStats.rangeShort24h") },
                  { id: "7", label: t("postStats.rangeShort7") },
                  { id: "30", label: t("postStats.rangeShort30") },
                  { id: "90", label: t("postStats.rangeShort90") },
                  { id: "all", label: t("postStats.rangeShortAll") },
                  { id: "custom", label: t("postStats.rangeCustom") },
                ] : [
                  { id: "7", label: t("postStats.range7") },
                  { id: "30", label: t("postStats.range30") },
                  { id: "90", label: t("postStats.range90") },
                  { id: "all", label: t("postStats.rangeAll") },
                  ...(infoTab === "overview" ? [{ id: "custom" as const, label: t("postStats.rangeCustom") }] : []),
                ]}
              />
            ) : null}
          </View>
        ) : null}

        {/* On-chain block — the only part that needs a mint. The iPhone app
            can't mint (App Store 3.1.1), so an unminted post leaves it out. */}
        {onTab("ownership") && !(isUnminted && !DIGITAL_PURCHASES_ENABLED) && (
        <Section>
          <View style={styles.rowBetween}>
            <View>
              <Text style={styles.label}>{t("postInfo.tokenId")}</Text>
              <Text style={styles.tokenId}>#{post.tokenId}</Text>
            </View>
            {/* "Minted on" below already says it, so only another state is marked. */}
            {isMinted || isUnminted ? null : (
              <StatusWord>{post.status}</StatusWord>
            )}
          </View>
          {isPlaceholderData && !post.mintTxHash && !isUnminted ? (
            <View style={styles.divider}>
              <SkeletonBlock style={{ width: "46%", height: 12 }} />
              <SkeletonBlock style={{ width: "32%", height: 12, marginTop: 12 }} />
            </View>
          ) : isUnminted ? (
            <View style={[styles.divider, styles.placeholder]}>
              <Icon name="Package" size={28} color="rgba(255,255,255,0.4)" />
              <Text style={[styles.muted, styles.centerText]}>{t("postInfo.mintToGenerate")}</Text>
              {isOwner && DIGITAL_PURCHASES_ENABLED && (
                <Pressable onPress={() => setMintSheet(true)} disabled={isMinting} style={[styles.button, isMinting && { opacity: 0.5 }]}>
                  {isMinting && <ActivityIndicator color="#FFFFFF" size="small" />}
                  <Text style={styles.buttonText}>{t("postInfo.mintPost")}</Text>
                </Pressable>
              )}
            </View>
          ) : (
            <>
              {created && (
                <View style={styles.divider}>
                  <Text style={styles.label}>{t("postInfo.mintedOn")}</Text>
                  <Text style={styles.value}>{formatPostDate(created, i18n.language, { year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" })}</Text>
                </View>
              )}
              {!!post.mintTxHash && (
                <View style={styles.divider}>
                  <Text style={styles.label}>{t("postInfo.transactionHash")}</Text>
                  <View style={styles.rowCenter}>
                    <Text style={styles.hash} selectable>{post.mintTxHash}</Text>
                    <Pressable onPress={() => copy(post.mintTxHash)} hitSlop={8} accessibilityLabel={t("postInfo.transactionHash")}>
                      <Icon name="Copy" size={18} color="rgba(255,255,255,0.6)" />
                    </Pressable>
                    {!!txUrl && (
                      <Pressable onPress={() => openInApp(txUrl)} hitSlop={8} accessibilityLabel={t("postInfo.viewOnExplorer", { explorer: EXPLORER_NAMES[chainId] || EXPLORER_NAMES[8453] })}>
                        <Icon name="ExternalLink" size={18} color="rgba(255,255,255,0.6)" />
                      </Pressable>
                    )}
                  </View>
                </View>
              )}
            </>
          )}
        </Section>
        )}

        {/* The creator's own stats: reach, badges, watch time, signed in vs out */}
        {showStatsPanel && infoTab !== "ownership" && <PostStatsSection tokenId={tokenId} views={views} post={postSnapshot} part={infoTab} range={shownRange} canReadEarnings={canReadEarnings} />}

        {isLive && onTab("overview") && (
          <Section title={t("postInfo.streamInfo")}>
            <View style={styles.rowCenter}>
              <Icon name="Radio" size={20} color={post.isLive ? "#F87171" : "#71717A"} />
              <View>
                <Text style={styles.value}>{post.isLive ? t("postInfo.currentlyLive") : t("postInfo.streamOffline")}</Text>
                <Text style={styles.muted}>{t("postInfo.totalViews", { count: post.totalViews ?? post.views ?? 0 })}</Text>
              </View>
            </View>
          </Section>
        )}

        {onTab("overview") && (
        <Section title={t("postInfo.creator")}>
          <Pressable style={styles.rowCenter} onPress={() => minter && showUserProfile(post.minterUsername || post.mintername || minter)}>
            <Avatar uri={getAvatarUrl(post.minterAvatarUrl || "")} size={44} name={creatorName} />
            <View style={{ flex: 1 }}>
              <Text style={styles.value} numberOfLines={1}>{creatorName}</Text>
              <Text style={styles.muted} numberOfLines={1}>{personHandle({ username: post.mintername })}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t("common.copy")} onPress={() => copy(minter)} hitSlop={8}>
              <Icon name="Copy" size={18} color="rgba(255,255,255,0.6)" />
            </Pressable>
          </Pressable>
          {/* A minted post says its date in the block above. */}
          {isUnminted && created ? (
            <Text style={[styles.muted, { marginTop: 12 }]}>
              {t("postStats.postedOn", { date: formatPostDate(created, i18n.language, { year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) })}
            </Text>
          ) : null}
        </Section>
        )}

        {isOwner && onTab("overview") && (
          <Section>
            <Pressable style={styles.rowCenter} onPress={() => setEditing(true)}>
              <Icon name="Pencil" size={18} color="#FFFFFF" />
              <Text style={styles.value}>{t("postOptions.editPost")}</Text>
            </Pressable>
            <Pressable style={[styles.rowCenter, { marginTop: 16 }]} onPress={() => setConfirmDelete(true)}>
              <Icon name="Trash2" size={18} color="#F87171" />
              <Text style={[styles.value, { color: "#F87171" }]}>{t("postOptions.deletePost")}</Text>
            </Pressable>
          </Section>
        )}

        {isOwner && onTab("overview") && (
          <Section title={t("postInfo.visibility")} right={savingVisibility ? <ActivityIndicator color="#FFFFFF" size="small" /> : null}>
            {([false, true] as const).map((hidden) => {
              const active = !!post.isHidden === hidden;
              return (
                <Pressable accessibilityState={{ selected: active }} key={String(hidden)} onPress={() => setHidden(hidden)} style={[styles.option, active && styles.optionActive]}>
                  <Icon name={hidden ? "Lock" : "Globe"} size={18} color="#FFFFFF" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.value}>{hidden ? t("postInfo.private") : t("postInfo.public")}</Text>
                    <Text style={styles.muted}>{hidden ? t("postInfo.privateDesc") : t("postInfo.publicDesc")}</Text>
                  </View>
                  {active && <Icon name="Check" size={18} color="#FFFFFF" />}
                </Pressable>
              );
            })}
          </Section>
        )}

        {/* Copies, royalties and owner extras belong to NFTs made in the
            market's Create tab; a post's mint is its 1,000 fractions. */}
        {showStatsPanel && infoTab === "ownership" && isMinted && postFractions ? (
          <Section title={t("postStats.holdersEarnTitle")}>
            <Text style={styles.muted}>{t("postStats.holdersEarnBody", { n: formatCount(editionSupply) })}</Text>
          </Section>
        ) : null}

        {onTab("ownership") && isMinted && tokenId && collectible && DIGITAL_PURCHASES_ENABLED ? (
          <Panel>
            <PostNftOffers tokenId={String(tokenId)} chainId={chainId} name={post.name || post.title}
              supply={edition?.supply} image={post.imageUrl ? getImageUrl(post.imageUrl) : fractionImageFor(post, 400)} />
          </Panel>
        ) : null}
        {onTab("ownership") && isMinted && tokenId && collectible ? (
          <>
            <CollectorPanel tokenId={tokenId} wrap={(facts) => <Panel>{facts}</Panel>} />
            <OwnersSection page tokenId={tokenId} wrap={(owners) => <Panel>{owners}</Panel>} />
          </>
        ) : null}

        {onTab("ownership") && !DIGITAL_PURCHASES_ENABLED && (isMinted || (isUnminted && isOwner)) && (
          <WebPurchaseLink path={`/app/post/${tokenId}/info`} style={{ marginHorizontal: 16, marginTop: 12 }} />
        )}
        {onTab("ownership") && isMinted && ownership === "unverified" && DIGITAL_PURCHASES_ENABLED && (
          <Text style={styles.muted}>{t("postInfo.ownersUnavailable")}</Text>
        )}
        {onTab("ownership") && isMinted && postFractions && DIGITAL_PURCHASES_ENABLED && (
          <Section
            title={t("postInfo.fractionOwnership")}
            right={
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Pressable onPress={() => setHistoryOpen(true)} accessibilityRole="button" testID="fraction-history-button" style={styles.smallButton}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Icon name="Network" size={13} color="#fff" />
                    <Text style={styles.buttonText}>{t("fractionHistory.button")}</Text>
                  </View>
                </Pressable>
              </View>
            }
          >
            <FractionHistorySheet tokenId={tokenId} visible={historyOpen} onClose={() => setHistoryOpen(false)} />
            <WholeSaleBanner tokenId={String(tokenId)} />
            {!!myBalance && myBalance > 0 && (
              <View style={styles.rowBetween}>
                <Text style={[styles.value, { flexShrink: 1 }]}>
                  {t("postInfo.yourFractions", { count: myBalance, total: editionSupply })}
                </Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Pressable
                    style={styles.smallButton}
                    onPress={() => setSending({ tokenId, chainId, post: postSnapshot })}
                    accessibilityRole="button"
                  >
                    <Text style={styles.buttonText}>{t("commandCentre.transfer", "Transfer")}</Text>
                  </Pressable>
                  <Pressable
                    style={styles.smallButton}
                    onPress={() => setSelling({ tokenId, chainId, post: postSnapshot })}
                    accessibilityRole="button"
                  >
                    <Text style={styles.buttonText}>{t("fractions.sell")}</Text>
                  </Pressable>
                </View>
              </View>
            )}
            {fromOffer && bids.isFetching && !verified && <ActivityIndicator color="#A1A1AA" size="small" />}
            {notice && <Text style={styles.muted}>{notice}</Text>}
            {fromOffer && offers.length > 0 && (
              <>
                <Text style={[styles.label, { marginTop: 8 }]}>{t("fractions.offersForYourFractions")}</Text>
                {offers.map(offer => (
                  <View key={offer.id} style={styles.listing}>
                    <View>
                      <Text style={styles.value}>
                        {t("fractions.fractionCountDot", { count: offer.quantity })} <DhbCoin size={11} /> {t("fractions.priceEach", { price: offer.price_per_fraction })}
                      </Text>
                      {String(offer.id) === offerId && (
                        <Text style={styles.label}>{t("fractions.notifiedOffer", { defaultValue: "Offer from notification" })}</Text>
                      )}
                      <Text style={styles.muted}><PersonName address={offer.buyer_address} /></Text>
                    </View>
                  </View>
                ))}
              </>
            )}
            <Text style={[styles.label, { marginTop: 8 }]}>{t("postInfo.forSale")}</Text>
            {asks.isLoading || (fromOffer && asks.isFetching && !asks.isFetchedAfterMount) ? (
              <SkeletonBlock style={styles.waitingRow} />
            ) : asks.isLoadingError && listings.length === 0 ? (
              <Text style={styles.muted}>{t("postInfo.unavailable")}</Text>
            ) : listings.length === 0 ? (
              <Text style={styles.muted}>{t("fractions.noneForSale")}</Text>
            ) : (
              (fromOffer ? listings : listings.slice(0, 5)).map((l) => (
                <Pressable key={l.id} style={styles.listing} onPress={() => setBuying(l)}>
                  <View style={{ flex: 1 }}>
                    {Number(l.price_per_fraction) === 0 ? (
                      <Text style={styles.value}>{t("fractions.freeBadge")}</Text>
                    ) : (
                      <Text style={styles.value}>${fmt(l.price_per_fraction)} <Text style={styles.muted}>{t("fractions.perFraction")}</Text></Text>
                    )}
                    <Text style={styles.muted}>
                      {t("fractions.availableCount", { count: l.quantity - l.filled_quantity })} · <PersonName address={l.seller_address} />
                    </Text>
                  </View>
                  <Icon name="ChevronRight" size={18} color="rgba(255,255,255,0.5)" />
                </Pressable>
              ))
            )}
            <Pressable
              style={[styles.button, { alignSelf: "stretch" }]}
              onPress={() => setOffering({ tokenId, chainId, title: postSnapshot.title ?? null, targetSeller: floor?.seller_address })}
            >
              <Text style={styles.buttonText}>{t("fractions.makeAnOffer")}</Text>
            </Pressable>

            {(loadingHolders || holders.length > 0) && <View style={[styles.rowBetween, { marginTop: 12 }]}>
              <Text style={styles.label}>{t("postInfo.distribution")}</Text>
              {loadingHolders ? null : (
                <Text style={styles.value}>
                  {/* The count is only shown when every fraction is accounted for. */}
                  {coverage < 100 ? `${coverage}%` : t("postInfo.owner", { count: holders.length })}
                </Text>
              )}
            </View>}
            {loadingHolders ? (
              <SkeletonBlock style={styles.waitingRow} />
            ) : holders.length === 0 ? (
              // A failed chain read, or no transfers in the scanned window, says
              // nothing about who owns it, so no "creator owns 100%" row here.
              <Text style={styles.muted}>{t("postInfo.ownersUnavailable")}</Text>
            ) : (
              <FractionOwnerRows holders={holders} editionSupply={editionSupply} onCopy={copy} />
            )}
          </Section>
        )}

        {/* The owner's stats panel above already has the full Engagement block
            (likes, dislikes, comments, like ratio) and views under Reach, so the
            owner only gets the post's tips here. */}
        {showStatsPanel ? (
          // Once the stats carry the money breakdown, tips are in it.
          canReadEarnings && infoTab === "earnings" && !ownerStats?.earnings ? (
            <Section title={t("postStats.tipsAllTime")}>
              <View style={styles.grid}>
                <Stat icon="Coins" value={postTips.toLocaleString()} label={t("postInfo.tipsOnPost")} />
              </View>
            </Section>
          ) : null
        ) : (
          <Section title={t("postInfo.engagement")}>
            <View style={styles.ratio}>
              <View style={styles.rowBetween}>
                <Text style={styles.muted}>{t("postInfo.likeRatio")}</Text>
                <Text style={styles.statValue}>{likeRatio}%</Text>
              </View>
              <View style={styles.bar}><View style={[styles.barFill, { width: `${likeRatio}%` }]} /></View>
            </View>
            <View style={styles.grid}>
              <Stat icon="Heart" value={formatCount(likes)} label={t("postInfo.likes")} />
              {dislikes > 0 && <Stat icon="ThumbsDown" value={formatCount(dislikes)} label={t("postInfo.dislikes")} />}
              <Stat icon="Eye" value={formatCount(views)} label={t("postInfo.views")} />
              <Stat icon="MessageSquare" value={formatCount(Number(comments) || 0)} label={t("postInfo.comments")} />
              {DIGITAL_PURCHASES_ENABLED && postTips > 0 && (
                <Stat icon="Coins" value={postTips.toLocaleString()} label={t("postInfo.tipsOnPost")} />
              )}
            </View>
            {tipNames.length > 0 && <Text style={styles.muted}>{t("tip.wallLabel")} · {tipNames.join(", ")}</Text>}
          </Section>
        )}

        {/* Who reacted - only the author gets person rows. On the first tab
            too, so the likes are there the moment Info opens. */}
        {isOwner && onTab("overview", "audience") && tokenId != null && (
          <PostReactorsSection
            tokenId={tokenId}
            photoUrl={
              viewer && viewer === post.minter?.toLowerCase() &&
              ["image", "feed-images"].includes(post.postType ?? "")
                ? fractionImageFor(post, 400)
                : undefined
            }
          />
        )}

        {isPPV && canReadEarnings && onTab("earnings") && (
          <Section title={t("postInfo.payPerView")}>
            <View style={styles.grid}>
              <Stat icon="Ticket" value={String(ppvSales ?? 0)} label={t("postInfo.ppvSales")} />
              {ppvPrice != null && (
                <Stat icon="Lock" value={<>{ppvPrice} {ppvUnit}</>} label={t("postInfo.price")} />
              )}
              {ppvPrice != null && (
                <Stat
                  icon="Coins"
                  value={<>{((ppvSales ?? 0) * Number(ppvPrice)).toLocaleString()} {ppvUnit}</>}
                  label={t("postInfo.totalRevenue")}
                />
              )}
            </View>
          </Section>
        )}

        {onTab("overview") && !!(post.name || stripSoundtrackTag(post.description)) && (
          <Section title={t("postInfo.content")}>
            {!!post.name?.trim() && <Text style={styles.value}>{post.name}</Text>}
            {!!stripSoundtrackTag(post.description) && <Text style={styles.muted}><PostStyledText text={stripSoundtrackTag(post.description)} /></Text>}
            {!!tokenId && <PostEditHistoryLine tokenId={tokenId} />}
          </Section>
        )}

        {/* License: how others may reuse it. Shown to everyone, same as web. */}
        {onTab("overview") && (() => {
          const license = parsePostLicense((post as { license?: string }).license);
          const cc = ccLicense(license);
          return (
            <Section title={t("postLicense.label")}>
              <Text style={styles.value} testID="post-info-license">{cc ? CC_LICENSE_NAMES[cc] : t("postLicense.allRightsReserved")}</Text>
              <Text style={[styles.muted, { marginTop: 4 }]}>{t(`postLicense.desc.${license}`)}</Text>
              {cc ? (
                <Pressable
                  onPress={() => { Linking.openURL(CC_LICENSE_URLS[cc]).catch(() => {}); }}
                  accessibilityRole="link"
                  hitSlop={8}
                  style={({ pressed }) => [{ marginTop: 8, alignSelf: "flex-start" }, pressed && { opacity: 0.85 }]}
                >
                  <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "600", textDecorationLine: "underline" }}>{t("postLicense.view")}</Text>
                </Pressable>
              ) : null}
            </Section>
          );
        })()}

        {onTab("overview") && !!post.videoUrl && (
          <TranscriptSection
            key={tokenId}
            tokenId={post.tokenId ?? tokenId}
            onSeek={(seconds) => {
              // This screen has no player: open the post at that moment.
              setPostStartTime(post.tokenId ?? tokenId, Math.floor(seconds));
              navigation.push(ScreenNames.FeedDetail, { tokenId: String(post.tokenId ?? tokenId) });
            }}
          />
        )}

        {onTab("overview") && categories.length > 0 && (
          <Section title={t("postInfo.categories")}>
            <Text style={styles.value}>{categories.join(", ")}</Text>
          </Section>
        )}
      </ScrollView>

      {isOwner && (
        <ConfirmModal
          visible={confirmDelete}
          title={t("postOptions.deleteConfirmTitle")}
          description={t("postOptions.deleteConfirmDesc")}
          confirmText={t("common.delete")}
          cancelText={t("common.cancel")}
          confirmKind="danger"
          loading={deleting}
          onConfirm={handleDelete}
          onCancel={() => setConfirmDelete(false)}
        />
      )}

      {isOwner && (
        <EditPostModal
          visible={editing}
          onClose={() => setEditing(false)}
          tokenId={post.tokenId}
          initialTitle={post.name || post.title || ""}
          initialDescription={post.description || ""}
          initialCategories={categories}
          initialContentRating={post.contentRating}
          initialForKids={post.forKids}
          initialSpoilerText={post.spoilerText}
          initialQuotePolicy={post.quotePolicy}
          initialLicense={(post as { license?: string }).license}
          initialReplyPolicy={post.replyPolicy}
          initialVisibility={shownVisibility(post as any)}
          initialShopLinks={post.shopLinks}
          canReplaceVideo={post.postType === "video" || (post.postType as string) === "short"}
          alwaysShowTitle={post.postType === "feed-audio"}
          onSuccess={(edited) => {
            queryClient.setQueryData(postKey, (old: any) => (old ? { ...old, ...edited } : old));
            queryClient.invalidateQueries({ queryKey: ["post-edit-history", tokenId] });
          }}
        />
      )}
      <BuyFractionSheet
        listing={buying}
        onClose={() => setBuying(null)}
        onSignIn={() => {
          setBuying(null);
          navigation.navigate(ScreenNames.SignIn);
        }}
        onMakeOffer={(l) => {
          setBuying(null);
          setOffering({
            tokenId: l.token_id,
            chainId: l.chain_id || chainId,
            targetSeller: l.seller_address,
            listingId: l.id,
            title: l.post_title,
          });
        }}
      />
      {isOwner && isUnminted && (
        <MintChainSheet
          visible={mintSheet}
          onClose={() => setMintSheet(false)}
          defaultChainId={chainId}
          isMinting={isMinting}
          hideEdition={!collectible}
          postType={post.postType}
          onConfirm={handleMint}
        />
      )}
      <SellFractionsSheet target={selling} onClose={() => setSelling(null)} />
      <SendFractionsSheet target={sending} onClose={() => setSending(null)} />
      <MakeOfferSheet target={offering} onClose={() => setOffering(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  processing: { alignItems: "center", paddingVertical: 32, gap: 12 },
  // Same 8pt side inset as the ScreenHeader island above, so the cards and
  // the top pill share their left and right edges.
  // Last card (Categories) clears the floating tab bar with a gap under it.
  body: { paddingHorizontal: 8, paddingTop: 16, gap: 16, paddingBottom: TAB_BAR_CONTENT_INSET + 16 },
  section: {
    backgroundColor: "rgba(255,255,255,0.05)",
    borderColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  waitingRow: { height: 44, borderRadius: 8, marginTop: 6 },
  distributionBar: { flexDirection: "row", height: 8, marginTop: 6, borderRadius: 4, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.1)" },
  ownerMarker: { width: 10, height: 10, borderRadius: 5 },
  holderRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10 },
  sectionFlat: { marginHorizontal: -8, paddingHorizontal: 16, paddingTop: 0, borderWidth: 0, borderBottomWidth: 1, borderRadius: 0, backgroundColor: "transparent" },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionTitle: { color: "rgba(255,255,255,0.6)", fontSize: 13, fontWeight: "600" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  rowCenter: { flexDirection: "row", alignItems: "center", gap: 12 },
  divider: { borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.1)", paddingTop: 14, gap: 4 },
  placeholder: { alignItems: "center", paddingVertical: 20, gap: 8 },
  label: { color: "rgba(255,255,255,0.6)", fontSize: 13, fontWeight: "500" },
  tokenId: { color: "#FFFFFF", fontSize: 22, fontWeight: "700", marginTop: 4 },
  value: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  heading: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  muted: { color: "rgba(255,255,255,0.6)", fontSize: 13, lineHeight: 18 },
  faint: { color: "rgba(255,255,255,0.4)", fontSize: 12, lineHeight: 16 },
  centerText: { textAlign: "center", maxWidth: 300 },
  hash: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 12,
    fontFamily: "monospace",
    backgroundColor: "rgba(255,255,255,0.05)",
    padding: 10,
    borderRadius: 8,
  },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  smallButton: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.12)" },
  buttonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  option: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, marginHorizontal: -12, borderRadius: 10 },
  optionActive: { backgroundColor: "rgba(255,255,255,0.08)" },
  listing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.1)",
    paddingVertical: 12,
  },
  ratio: { gap: 8 },
  bar: { height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.1)", overflow: "hidden" },
  barFill: { height: "100%", backgroundColor: "#FFFFFF", borderRadius: 4 },
  grid: { gap: 0 },
  stat: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  statValue: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  statLabel: { flex: 1, color: "rgba(255,255,255,0.8)", fontSize: 14 },
});
