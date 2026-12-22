/**
 * FractionsScreen
 * ===============
 * Native port of web's /app/fractions: browse every listing, manage what you
 * hold, and read the tape.
 *
 * A minted post is 1000 ERC-1155 units of one token id, so every minted post
 * is already divisible. The drawer row used to open the website for this;
 * buying from a listing, settling an open trade and answering an offer all
 * sign from the wallet the app already holds, so they belong here.
 *
 * The menu calls this screen Market. Four tabs, as on web (Request 01a530f5):
 *   - NFTs (no `tab`, or `tab: "nfts"`): the NFT market, its own sections in
 *     `view` (Browse, Create, Earn, Yours, Rankings, Activity).
 *   - Fractions (`tab: "fractions"`): every fraction listing.
 *   - Mine (`tab: "mine"`, part in `sub`): owned, created, for sale, on auction.
 *   - Activity (`tab: "activity"`): the whole market tape. The drawer has no
 *     Activity row.
 * Old links keep working: `browse` opens Fractions, `portfolio` opens Mine,
 * `collect` and `marketplace` open NFTs, `drops` opens the weekly drop under
 * Fractions. Accounts and usernames have their own screens and drawer rows, so
 * `tab: "accounts" | "usernames"` opens those.
 *
 * iOS keeps only the NFT market, view only: fraction trading is left out of
 * the App Store build (guideline 3.1.1).
 */
import React, { useEffect, useState } from "react";
import { View, StyleSheet, Pressable, Text } from "react-native";
import GlassModal from "../components/ui/GlassModal";
import { shareWithRef } from "../libs/shareRef";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import BrowseFractionsTab from "../components/Fractions/BrowseFractionsTab";
import MineView, { asMinePart } from "../components/Fractions/MineView";
import ActivityTab from "../components/Fractions/ActivityTab";
import DropsTab from "../components/Collect/DropsTab";
import type { NftTarget } from "../services/nft-market.service";
import BuyFractionSheet from "../components/Fractions/BuyFractionSheet";
import SellFractionsSheet, { type SellTarget } from "../components/Fractions/SellFractionsSheet";
import SendFractionsSheet, { type SendTarget } from "../components/Fractions/SendFractionsSheet";
import MakeOfferSheet, { type OfferTarget } from "../components/Fractions/MakeOfferSheet";
import { ScreenNames } from "../navigation/ScreenNames";
import { ShareLinks } from "../navigation/linking.config";
import { theme } from "../theme";
import { PageTabs } from "../components/page/PageKit";
import { NftMarketView } from "./NftMarketScreen";
import { DIGITAL_PURCHASES_ENABLED } from "../config/storefront";
import {
  DEFAULT_FRACTION_CHAIN,
  useFractionWallet,
  useOpenTrades,
  type FractionListing,
} from "../hooks/useFractionMarket";

/** The Market's tabs. */
type Group = "nfts" | "fractions" | "mine" | "activity";
/** One part of a tab, shown in full: the weekly drop, under Fractions. */
type Part = "drops";
type View_ = Group | Part;
const GROUP_OF: Record<View_, Group> = {
  nfts: "nfts",
  fractions: "fractions", drops: "fractions",
  mine: "mine",
  activity: "activity",
};
/** Old `tab` values and the tab they open now. */
const OLD_TABS: Record<string, View_> = {
  collect: "nfts", marketplace: "nfts", browse: "fractions", portfolio: "mine",
};
/** Tab artwork: theme icon keys (theme/icons.ts). */
const GROUP_TABS: { key: Group; icon: string; labelKey: string; fallback: string }[] = [
  { key: "nfts", icon: "nfts", labelKey: "nftMarket.shortTitle", fallback: "NFTs" },
  { key: "fractions", icon: "fractions", labelKey: "fractions.title", fallback: "Fractions" },
  { key: "mine", icon: "wallet", labelKey: "fractions.tabMine", fallback: "Mine" },
  { key: "activity", icon: "stats", labelKey: "fractions.tabActivity", fallback: "Activity" },
];
/** The App Store build keeps the NFT market only, view only (guideline 3.1.1). */
const NFTS_ONLY = !DIGITAL_PURCHASES_ENABLED;
const viewOf = (asked: unknown): View_ => {
  if (NFTS_ONLY) return "nfts";
  if (typeof asked !== "string" || !asked) return "nfts";
  if (Object.prototype.hasOwnProperty.call(OLD_TABS, asked)) return OLD_TABS[asked];
  return Object.prototype.hasOwnProperty.call(GROUP_OF, asked) ? (asked as View_) : "nfts";
};
const NFT_PARAMS = { view: undefined, chain: undefined, contract: undefined, token: undefined };

export default function FractionsScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const wallet = useFractionWallet();
  const route = useRoute<any>();
  const nftsOnly = NFTS_ONLY;
  const [view, setView] = useState<View_>(() => viewOf(route.params?.tab));
  const group = GROUP_OF[view];
  const part: Part | null = GROUP_OF[view] !== view ? (view as Part) : null;
  // A second link into an already open screen (a notification, the menu row).
  useEffect(() => {
    if (route.params?.tab) setView(viewOf(route.params.tab));
  }, [route.params?.tab]);
  // Accounts and usernames have their own screens now.
  useEffect(() => {
    const asked = route.params?.tab;
    if (NFTS_ONLY || (asked !== "accounts" && asked !== "usernames")) return;
    navigation.replace(asked === "accounts" ? ScreenNames.Accounts : ScreenNames.Usernames, route.params?.sub ? { tab: route.params.sub } : undefined);
  }, [route.params?.tab, route.params?.sub, navigation]);
  const [nftOpen, setNftOpen] = useState<NftTarget | undefined>(undefined);
  const openFull = (next: View_) => {
    setNftOpen(undefined);
    setView(next);
  };
  // A tab tap opens that tab; from one of its parts it goes back to the tab.
  const openGroup = (next: Group) => {
    navigation.setParams({ tab: undefined, scope: undefined, sub: undefined, ...NFT_PARAMS });
    openFull(next);
  };
  const onTab = (next: Group) => {
    if (next !== view) openGroup(next);
  };
  const openNft = (n: NftTarget) => {
    setNftOpen(n);
    setNftKey((k) => k + 1);
    setView("nfts");
  };
  // Create (top right): both open the market's maker, which makes the NFT or
  // fractions without posting; posting is asked after.
  const [createOpen, setCreateOpen] = useState(false);
  const [nftKey, setNftKey] = useState(0);
  const startMaker = (make?: "nft" | "fraction") => {
    setCreateOpen(false);
    navigation.setParams({ tab: "nfts", scope: undefined, view: "create", make });
    setNftOpen(undefined);
    setView("nfts");
    setNftKey((k) => k + 1);
  };
  // Mine's "NFTs in your wallet": the market's Yours view.
  const openWallet = () => {
    navigation.setParams({ tab: "nfts", scope: undefined, view: "mine", make: undefined });
    setNftOpen(undefined);
    setView("nfts");
    setNftKey((k) => k + 1);
  };
  const startFraction = () => startMaker("fraction");
  const startNft = () => startMaker("nft");
  const [buying, setBuying] = useState<FractionListing | null>(null);
  const [selling, setSelling] = useState<SellTarget | null>(null);
  const [sending, setSending] = useState<SendTarget | null>(null);
  const [offering, setOffering] = useState<OfferTarget | null>(null);
  const { data: openTrades } = useOpenTrades(wallet);

  // Anything with a clock on it gets a count on the Mine tab, so a delivery
  // window cannot quietly run out while the user is on a different tab.
  const needsAction = (openTrades?.toDeliver.length || 0) + (openTrades?.toPay.length || 0);

  const signIn = () => {
    setBuying(null);
    navigation.navigate(ScreenNames.SignIn);
  };
  const openPost = (tokenId: string) => navigation.navigate(ScreenNames.FeedDetail, { postId: tokenId });

  const share = () => {
    const url = view === "nfts" ? ShareLinks.nfts() : ShareLinks.fractions();
    const message = view === "nfts" ? t("nftMarket.shareMessage", { defaultValue: "Buy and sell NFTs on Riftn" }) : t("fractions.shareMessage");
    // The App Store build shares the bare link, without the buy-and-sell line.
    void shareWithRef({ message: DIGITAL_PURCHASES_ENABLED ? `${message}\n${url}` : url, url });
  };

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={t("nav.nfts", { defaultValue: "NFTs & Fractions" })}
        subtitle={view === "fractions" ? t("fractions.perUpload") : undefined}
        icon={nftsOnly ? "nfts" : "market"}
        onBackPress={part && !nftsOnly ? () => openGroup(group) : undefined}
        rightContent={
          <View style={styles.actions}>
          {DIGITAL_PURCHASES_ENABLED ? (
            <Pressable onPress={() => setCreateOpen(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("fractions.create", { defaultValue: "Create" })}>
              <View style={styles.islandBtn}>
                <Icon name="Plus" size={18} color={theme.colors.accent} />
              </View>
            </Pressable>
          ) : null}
          <Pressable onPress={share} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("fractions.share")}>
            <View style={styles.islandBtn}>
              <Icon name="Share2" size={18} color={theme.colors.accent} />
            </View>
          </Pressable>
          </View>
        }
        tabs={
          nftsOnly ? undefined : <PageTabs
            value={group}
            onChange={onTab}
            tabs={GROUP_TABS.map(({ key, icon, labelKey, fallback }) => ({
              id: key,
              icon,
              label: t(labelKey, { defaultValue: fallback }),
              count: key === "mine" && needsAction > 0 ? needsAction : undefined,
            }))}
          />
        }
      />

      <View style={styles.body}>
        {view === "nfts" ? (
          <NftMarketView key={nftKey} embedded initialOpen={nftOpen} />
        ) : view === "drops" ? (
          <DropsTab signedIn={!!wallet} onOpenPost={openPost} />
        ) : view === "fractions" ? (
          <BrowseFractionsTab onOpenListing={setBuying} />
        ) : view === "mine" ? (
          <MineView
            initialPart={asMinePart(route.params?.sub)}
            onSignIn={signIn}
            onOpenPost={openPost}
            onOpenNft={openNft}
            onOpenWallet={openWallet}
            onOpenMaker={() => startMaker()}
            onSell={(p) =>
              setSelling({
                tokenId: p.tokenId,
                chainId: p.chainId,
                post: {
                  title: p.title || undefined,
                  imageUrl: p.imageUrl || undefined,
                  type: p.postType || undefined,
                },
              })
            }
            onSend={(p) =>
              setSending({
                tokenId: p.tokenId,
                chainId: p.chainId,
                post: {
                  title: p.title || undefined,
                  imageUrl: p.imageUrl || undefined,
                  type: p.postType || undefined,
                },
              })
            }
          />
        ) : (
          <ActivityTab
            includePayments={route.params?.tab === "activity" && route.params?.scope === "all"}
            onOpenPost={openPost}
            onOpenNft={openNft}
          />
        )}
      </View>

      <BuyFractionSheet
        listing={buying}
        onClose={() => setBuying(null)}
        onSignIn={signIn}
        onOpenPost={(l) => {
          setBuying(null);
          openPost(l.token_id);
        }}
        onMakeOffer={(l) => {
          setBuying(null);
          setOffering({
            tokenId: l.token_id,
            chainId: l.chain_id || DEFAULT_FRACTION_CHAIN,
            targetSeller: l.seller_address,
            listingId: l.id,
            title: l.post_title,
          });
        }}
      />
      <SellFractionsSheet target={selling} onClose={() => setSelling(null)} />
      <SendFractionsSheet target={sending} onClose={() => setSending(null)} />
      <MakeOfferSheet target={offering} onClose={() => setOffering(null)} />
      <GlassModal visible={createOpen} onClose={() => setCreateOpen(false)} presentation="bottom" dragFromContent>
        <Text style={styles.sheetTitle}>{t("fractions.create", { defaultValue: "Create" })}</Text>
        <Pressable onPress={startNft} accessibilityRole="button" style={styles.createRow}>
          <Icon name="Gem" size={20} color="#fff" />
          <View style={{ flex: 1 }}>
            <Text style={styles.createTitle}>{t("fractions.createNft", { defaultValue: "NFT" })}</Text>
            <Text style={styles.createHint}>{t("nftCreate.kindNftHint", { defaultValue: "1 of 1, or as many copies as you like" })}</Text>
          </View>
          <Icon name="ChevronRight" size={18} color="rgba(255,255,255,0.4)" />
        </Pressable>
        <Pressable onPress={startFraction} accessibilityRole="button" style={styles.createRow}>
          <Icon name="PieChart" size={20} color="#fff" />
          <View style={{ flex: 1 }}>
            <Text style={styles.createTitle}>{t("fractions.createFraction", { defaultValue: "Fraction" })}</Text>
            <Text style={styles.createHint}>{t("nftCreate.kindFractionHint", { defaultValue: "Split into 1K pieces people can buy and sell" })}</Text>
          </View>
          <Icon name="ChevronRight" size={18} color="rgba(255,255,255,0.4)" />
        </Pressable>
      </GlassModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  body: { flex: 1 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  createRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14 },
  createTitle: { color: "#fff", fontSize: 15, fontWeight: "600" },
  createHint: { color: "rgba(255,255,255,0.55)", fontSize: 12, marginTop: 2 },
  sheetTitle: { color: "#fff", fontSize: 17, fontWeight: "700", paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  islandBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.07)",
  },
});
