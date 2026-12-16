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
 * The menu calls this screen Market. The username market is its Usernames
 * tab (route param `tab: "usernames"`) and the account market its Accounts tab
 * (`tab: "accounts"`); the Usernames and Accounts screens still exist for
 * links. The NFT market is the NFTs tab here (route param `tab: "nfts"`). iOS keeps
 * only that tab: fraction trading is left out of the App Store build, and the
 * market is view only there.
 *
 * Four tabs, as on web (Requests 01a530f5, 6392636a, a34d8323):
 *   - NFTs & Fractions (no `tab`): Fractions, NFTs and Drops, each in a fixed
 *     row with "See all". Nothing else is mixed in.
 *   - Mine (`tab: "mine"`, part in `sub`): owned, created, for sale, on auction.
 *   - Marketplace (`tab: "marketplace"`): Accounts, Usernames and Stores.
 *   - Activity (`tab: "activity"`): the tape. The drawer has no Activity row.
 * "See all" opens one part in full under its tab; back returns to the tab.
 * The old `tab: "portfolio"` opens Mine. iOS still shows the NFT market only.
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
import FractionsOverview, { type OverviewSection } from "../components/Fractions/FractionsOverview";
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
import { UsernamesBody, useUsernamesTabs, asUsernamesTab, type UsernamesTab } from "./UsernamesScreen";
import { AccountsBody, useAccountsTabs, asAccountsTab, type AccountsTab } from "./AccountsScreen";
import { DIGITAL_PURCHASES_ENABLED } from "../config/storefront";
import {
  DEFAULT_FRACTION_CHAIN,
  useFractionWallet,
  useOpenTrades,
  type FractionListing,
} from "../hooks/useFractionMarket";

/** The Market's tabs. */
type Group = "collect" | "mine" | "marketplace" | "activity";
/** One part of a tab, shown in full. Stores opens its own screen. */
type Part = "browse" | "nfts" | "drops" | "accounts" | "usernames";
type View_ = Group | Part;
const GROUP_OF: Record<View_, Group> = {
  collect: "collect", browse: "collect", nfts: "collect", drops: "collect",
  mine: "mine",
  marketplace: "marketplace", accounts: "marketplace", usernames: "marketplace",
  activity: "activity",
};
/** Tab artwork: theme icon keys (theme/icons.ts). */
const GROUP_TABS: { key: Group; icon: string; labelKey: string; fallback: string }[] = [
  { key: "collect", icon: "nfts", labelKey: "fractions.tabCollect", fallback: "NFTs & Fractions" },
  { key: "mine", icon: "wallet", labelKey: "fractions.tabMine", fallback: "Mine" },
  { key: "marketplace", icon: "stores", labelKey: "fractions.tabMarketplace", fallback: "Marketplace" },
  { key: "activity", icon: "stats", labelKey: "fractions.tabActivity", fallback: "Activity" },
];
const SECTIONS: Record<"collect" | "marketplace", OverviewSection[]> = {
  collect: ["browse", "nfts", "drops"],
  marketplace: ["accounts", "usernames", "stores"],
};
/** The App Store build keeps the NFT market only, view only (guideline 3.1.1). */
const NFTS_ONLY = !DIGITAL_PURCHASES_ENABLED;
const viewOf = (asked: unknown): View_ => {
  if (NFTS_ONLY) return "nfts";
  // Portfolio became the Mine tab.
  if (asked === "portfolio") return "mine";
  return typeof asked === "string" && Object.prototype.hasOwnProperty.call(GROUP_OF, asked) ? (asked as View_) : "collect";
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
  const [nftOpen, setNftOpen] = useState<NftTarget | undefined>(undefined);
  // The Usernames part's own tabs (Browse, Mine, Sell, Offers).
  const usernameTabs = useUsernamesTabs();
  const [usernameTab, setUsernameTab] = useState<UsernamesTab>(() => asUsernamesTab(route.params?.sub) ?? "browse");
  // The Accounts part's own tabs (Browse, Sell).
  const accountTabs = useAccountsTabs();
  const [accountTab, setAccountTab] = useState<AccountsTab>(() => asAccountsTab(route.params?.sub) ?? "browse");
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
  const onSeeAll = (id: OverviewSection) => {
    if (id === "stores") navigation.navigate(ScreenNames.Stores);
    else if (id !== "portfolio" && id !== "activity") openFull(id);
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
  // Selling a handle or a whole account opens that part's Sell tab.
  const startSale = (to: "usernames" | "accounts") => {
    setCreateOpen(false);
    navigation.setParams({ tab: undefined, scope: undefined, ...NFT_PARAMS });
    setNftOpen(undefined);
    if (to === "usernames") setUsernameTab("sell");
    else setAccountTab("sell");
    setView(to);
  };
  const canSell = !nftsOnly;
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
        title={t("nav.market", { defaultValue: "Market" })}
        subtitle={view === "browse" ? t("fractions.perUpload") : view === "usernames" ? t("usernames.subtitle") : view === "accounts" ? t("accounts.subtitle") : undefined}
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
        {view === "collect" || view === "marketplace" ? (
          <FractionsOverview
            key={view}
            sections={SECTIONS[view]}
            titles={{
              browse: t("fractions.title"),
              nfts: t("nftMarket.shortTitle", { defaultValue: "NFTs" }),
              drops: t("collect.dropsTab", { defaultValue: "Drops" }),
              accounts: t("screens.accounts"),
              usernames: t("screens.usernames"),
              stores: t("screens.stores"),
            }}
            onSeeAll={onSeeAll}
            onOpenListing={setBuying}
            onOpenNft={openNft}
            onOpenPost={openPost}
            onSignIn={signIn}
          />
        ) : view === "nfts" ? (
          <NftMarketView key={nftKey} embedded initialOpen={nftOpen} />
        ) : view === "accounts" ? (
          <>
            {/* flexGrow: 0, or the sideways tab row stretches down the screen. */}
            <View style={styles.tabsWrap}>
              <PageTabs value={accountTab} onChange={setAccountTab} tabs={accountTabs} size="sm" />
            </View>
            <AccountsBody tab={accountTab} />
          </>
        ) : view === "usernames" ? (
          <>
            {/* flexGrow: 0, or the sideways tab row stretches down the screen. */}
            <View style={styles.tabsWrap}>
              <PageTabs value={usernameTab} onChange={setUsernameTab} tabs={usernameTabs} size="sm" />
            </View>
            <UsernamesBody tab={usernameTab} onTab={setUsernameTab} />
          </>
        ) : view === "drops" ? (
          <DropsTab signedIn={!!wallet} onOpenPost={openPost} />
        ) : view === "browse" ? (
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
        <Pressable onPress={startFraction} accessibilityRole="button" style={styles.createRow}>
          <Icon name="PieChart" size={20} color="#fff" />
          <View style={{ flex: 1 }}>
            <Text style={styles.createTitle}>{t("fractions.createFraction", { defaultValue: "Fraction" })}</Text>
            <Text style={styles.createHint}>{t("nftCreate.kindFractionHint", { defaultValue: "Split into 1K pieces people can buy and sell" })}</Text>
          </View>
          <Icon name="ChevronRight" size={18} color="rgba(255,255,255,0.4)" />
        </Pressable>
        <Pressable onPress={startNft} accessibilityRole="button" style={styles.createRow}>
          <Icon name="Gem" size={20} color="#fff" />
          <View style={{ flex: 1 }}>
            <Text style={styles.createTitle}>{t("fractions.createNft", { defaultValue: "NFT" })}</Text>
            <Text style={styles.createHint}>{t("nftCreate.kindNftHint", { defaultValue: "1 of 1, or as many copies as you like" })}</Text>
          </View>
          <Icon name="ChevronRight" size={18} color="rgba(255,255,255,0.4)" />
        </Pressable>
        {canSell ? (
          <Pressable onPress={() => startSale("usernames")} accessibilityRole="button" style={styles.createRow}>
            <Icon name="AtSign" size={20} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={styles.createTitle}>{t("fractions.createUsername", { defaultValue: "Username" })}</Text>
              <Text style={styles.createHint}>{t("fractions.createUsernameHint", { defaultValue: "Put a handle you own up for sale" })}</Text>
            </View>
            <Icon name="ChevronRight" size={18} color="rgba(255,255,255,0.4)" />
          </Pressable>
        ) : null}
        {canSell ? (
          <Pressable onPress={() => startSale("accounts")} accessibilityRole="button" style={styles.createRow}>
            <Icon name="UserRound" size={20} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={styles.createTitle}>{t("fractions.createAccount", { defaultValue: "Account" })}</Text>
              <Text style={styles.createHint}>{t("fractions.createAccountHint", { defaultValue: "Sell your whole account" })}</Text>
            </View>
            <Icon name="ChevronRight" size={18} color="rgba(255,255,255,0.4)" />
          </Pressable>
        ) : null}
      </GlassModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  body: { flex: 1 },
  tabsWrap: { marginBottom: 8, flexGrow: 0 },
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
