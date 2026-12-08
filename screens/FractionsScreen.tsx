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
 * With no `tab` param the screen opens on the main view: every part on one
 * scrolling page in tab order, each in a fixed row with "See all". The tab
 * bar follows the scroll and a tab tap scrolls to its part; "See all" opens
 * the part's full view, and back (or any tab) returns to the main view.
 */
import React, { useEffect, useRef, useState } from "react";
import { View, StyleSheet, Pressable, Text } from "react-native";
import GlassModal from "../components/ui/GlassModal";
import { shareWithRef } from "../libs/shareRef";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import BrowseFractionsTab from "../components/Fractions/BrowseFractionsTab";
import PortfolioTab from "../components/Fractions/PortfolioTab";
import ActivityTab from "../components/Fractions/ActivityTab";
import DropsTab from "../components/Collect/DropsTab";
import FractionsOverview, { type FractionsOverviewHandle } from "../components/Fractions/FractionsOverview";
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

type Tab = "browse" | "nfts" | "drops" | "accounts" | "usernames" | "portfolio" | "activity";

/** Tab artwork: theme icon keys (theme/icons.ts). */
const ALL_TABS: { key: Tab; icon: string; labelKey: string; fallback?: string }[] = [
  { key: "browse", icon: "search", labelKey: "fractions.title" },
  { key: "nfts", icon: "nfts", labelKey: "nftMarket.shortTitle", fallback: "NFTs" },
  { key: "drops", icon: "events", labelKey: "collect.dropsTab", fallback: "Drops" },
  { key: "accounts", icon: "accounts", labelKey: "screens.accounts" },
  { key: "usernames", icon: "usernames", labelKey: "screens.usernames" },
  { key: "portfolio", icon: "fractions", labelKey: "fractions.tabPortfolio" },
  { key: "activity", icon: "stats", labelKey: "fractions.tabActivity" },
];
const TABS = DIGITAL_PURCHASES_ENABLED ? ALL_TABS : ALL_TABS.filter((x) => x.key === "nfts");
const SECTIONS = TABS.map((x) => x.key);
/** The main view, every part on one page, or one part in full. */
type View_ = "overview" | Tab;
const NFT_PARAMS = { view: undefined, chain: undefined, contract: undefined, token: undefined };

export default function FractionsScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const wallet = useFractionWallet();
  const route = useRoute<any>();
  const nftsOnly = TABS.length === 1;
  const [view, setView] = useState<View_>(() => {
    const asked = route.params?.tab as Tab | undefined;
    if (asked && TABS.some((x) => x.key === asked)) return asked;
    // The App Store build has the NFT market only, so no main view there.
    return nftsOnly ? "nfts" : "overview";
  });
  const tab: Tab | null = view === "overview" ? null : view;
  // A second link into an already open screen (a notification, the menu row).
  useEffect(() => {
    const asked = route.params?.tab as Tab | undefined;
    if (asked && TABS.some((x) => x.key === asked)) setView(asked);
  }, [route.params?.tab]);
  // The part the tab bar shows on the main view (follows the scroll).
  const [spy, setSpy] = useState<Tab>(TABS[0].key);
  const overviewRef = useRef<FractionsOverviewHandle>(null);
  const pendingSection = useRef<Tab | null>(null);
  const [nftOpen, setNftOpen] = useState<NftTarget | undefined>(undefined);
  // The Usernames part's own tabs (Browse, Mine, Sell, Offers).
  const usernameTabs = useUsernamesTabs();
  const [usernameTab, setUsernameTab] = useState<UsernamesTab>(() => asUsernamesTab(route.params?.sub) ?? "browse");
  // The Accounts part's own tabs (Browse, Sell).
  const accountTabs = useAccountsTabs();
  const [accountTab, setAccountTab] = useState<AccountsTab>(() => asAccountsTab(route.params?.sub) ?? "browse");
  const openFull = (next: Tab) => {
    setNftOpen(undefined);
    setView(next);
  };
  const backToOverview = (at: Tab) => {
    navigation.setParams({ tab: undefined, scope: undefined, ...NFT_PARAMS });
    setNftOpen(undefined);
    pendingSection.current = at;
    setSpy(at);
    setView("overview");
  };
  useEffect(() => {
    if (view !== "overview" || !pendingSection.current) return;
    const at = pendingSection.current;
    pendingSection.current = null;
    overviewRef.current?.scrollTo(at, false);
  }, [view]);
  // A tab tap on the main view scrolls to its part; from a full view it goes
  // back to the main view, at that part.
  const onTab = (next: Tab) => {
    if (nftsOnly) return setView(next);
    if (next === "nfts" && view !== "nfts") return openFull("nfts");
    if (view === "overview") overviewRef.current?.scrollTo(next, true);
    else backToOverview(next);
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
  const startMaker = (make: "nft" | "fraction") => {
    setCreateOpen(false);
    navigation.setParams({ tab: "nfts", scope: undefined, view: "create", make });
    setNftOpen(undefined);
    setView("nfts");
    setNftKey((k) => k + 1);
  };
  // Selling a handle or a whole account opens that part's Sell tab.
  const startSale = (part: "usernames" | "accounts") => {
    setCreateOpen(false);
    navigation.setParams({ tab: undefined, scope: undefined, ...NFT_PARAMS });
    setNftOpen(undefined);
    if (part === "usernames") setUsernameTab("sell");
    else setAccountTab("sell");
    setView(part);
  };
  const canSell = (part: Tab) => TABS.some((x) => x.key === part);
  const startFraction = () => startMaker("fraction");
  const startNft = () => startMaker("nft");
  const [buying, setBuying] = useState<FractionListing | null>(null);
  const [selling, setSelling] = useState<SellTarget | null>(null);
  const [sending, setSending] = useState<SendTarget | null>(null);
  const [offering, setOffering] = useState<OfferTarget | null>(null);
  const { data: openTrades } = useOpenTrades(wallet);

  // Anything with a clock on it gets a count on the tab, so a delivery window
  // cannot quietly run out while the user is on a different tab.
  const needsAction = (openTrades?.toDeliver.length || 0) + (openTrades?.toPay.length || 0);

  const signIn = () => {
    setBuying(null);
    navigation.navigate(ScreenNames.SignIn);
  };
  const openPost = (tokenId: string) => navigation.navigate(ScreenNames.FeedDetail, { postId: tokenId });

  const share = () => {
    const url = tab === "nfts" ? ShareLinks.nfts() : ShareLinks.fractions();
    const message = tab === "nfts" ? t("nftMarket.shareMessage", { defaultValue: "Buy and sell NFTs on Riftn" }) : t("fractions.shareMessage");
    // The App Store build shares the bare link, without the buy-and-sell line.
    void shareWithRef({ message: DIGITAL_PURCHASES_ENABLED ? `${message}\n${url}` : url, url });
  };

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={t("nav.market", { defaultValue: "Market" })}
        subtitle={tab === "browse" ? t("fractions.perUpload") : tab === "usernames" ? t("usernames.subtitle") : tab === "accounts" ? t("accounts.subtitle") : undefined}
        icon={nftsOnly ? "nfts" : "fractions"}
        onBackPress={tab && !nftsOnly ? () => backToOverview(tab) : undefined}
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
          /* Anything with a clock on it gets a count on the tab. */
          nftsOnly ? undefined : <PageTabs
            value={tab ?? spy}
            onChange={onTab}
            tabs={TABS.map(({ key, icon, labelKey, fallback }) => ({
              id: key,
              icon,
              label:
                key === "portfolio" && needsAction > 0
                  ? t("fractions.tabPortfolioCount", { count: needsAction })
                  : t(labelKey, fallback ? { defaultValue: fallback } : undefined),
            }))}
          />
        }
      />

      <View style={styles.body}>
        {view === "overview" ? (
          <FractionsOverview
            ref={overviewRef}
            sections={SECTIONS}
            titles={{
              browse: t("fractions.title"),
              nfts: t("nftMarket.shortTitle", { defaultValue: "NFTs" }),
              drops: t("collect.dropsTab", { defaultValue: "Drops" }),
              accounts: t("screens.accounts"),
              usernames: t("screens.usernames"),
              portfolio: needsAction > 0 ? t("fractions.tabPortfolioCount", { count: needsAction }) : t("fractions.tabPortfolio"),
              activity: t("fractions.tabActivity"),
            }}
            onSeeAll={openFull}
            onActiveChange={setSpy}
            onOpenListing={setBuying}
            onOpenNft={openNft}
            onOpenPost={openPost}
            onSignIn={signIn}
          />
        ) : tab === "nfts" ? (
          <NftMarketView key={nftKey} embedded initialOpen={nftOpen} />
        ) : tab === "accounts" ? (
          <>
            {/* flexGrow: 0, or the sideways tab row stretches down the screen. */}
            <View style={styles.tabsWrap}>
              <PageTabs value={accountTab} onChange={setAccountTab} tabs={accountTabs} size="sm" />
            </View>
            <AccountsBody tab={accountTab} />
          </>
        ) : tab === "usernames" ? (
          <>
            {/* flexGrow: 0, or the sideways tab row stretches down the screen. */}
            <View style={styles.tabsWrap}>
              <PageTabs value={usernameTab} onChange={setUsernameTab} tabs={usernameTabs} size="sm" />
            </View>
            <UsernamesBody tab={usernameTab} onTab={setUsernameTab} />
          </>
        ) : tab === "drops" ? (
          <DropsTab signedIn={!!wallet} onOpenPost={openPost} />
        ) : tab === "browse" ? (
          <BrowseFractionsTab onOpenListing={setBuying} />
        ) : tab === "portfolio" ? (
          <PortfolioTab
            onSignIn={signIn}
            onOpenPost={openPost}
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
        {canSell("usernames") ? (
          <Pressable onPress={() => startSale("usernames")} accessibilityRole="button" style={styles.createRow}>
            <Icon name="AtSign" size={20} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={styles.createTitle}>{t("fractions.createUsername", { defaultValue: "Username" })}</Text>
              <Text style={styles.createHint}>{t("fractions.createUsernameHint", { defaultValue: "Put a handle you own up for sale" })}</Text>
            </View>
            <Icon name="ChevronRight" size={18} color="rgba(255,255,255,0.4)" />
          </Pressable>
        ) : null}
        {canSell("accounts") ? (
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
