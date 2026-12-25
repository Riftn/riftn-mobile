import { translateCopy as _translateCopy } from '../i18n/copy';
import React, { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { APP_TOKENS_QUERY_KEY, useAppTokensEnabled } from "../hooks/useAppTokens";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { useAuthState } from "../context/AuthContext";
import { useGateToHome } from "../hooks/useGateToHome";
import { useBannedAccount } from "../hooks/useBannedAccount";
import { useFocusedInterval } from "../hooks/useFocusedInterval";
import { DIGITAL_PURCHASES_ENABLED, IOS_TOKEN_STORE } from "../config/storefront";
import {
  View,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import type { IconName } from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { PageSection, PageTabs } from "../components/page/PageKit";
import DpayInfoCards from "../components/Dpay/DpayInfoCards";
import DpayTopUpForm from "../components/Dpay/DpayTopUpForm";
import PeerEstimate from "../components/Dpay/PeerEstimate";
import DpayTransactions from "../components/Dpay/DpayTransactions";
import DpayAbout from "../components/Dpay/DpayAbout";
import StakingTab from "../components/Wallet/StakingTab";
import { AppTokenStaking } from "../components/Wallet/AppTokenStaking";
import BridgeTab from "../components/Wallet/BridgeTab";
import SolanaTab from "../components/Wallet/SolanaTab";
import WalletOverview from "../components/Wallet/WalletOverview";
import { getSupply, getSuccessTotal, getDpayPrice } from "../services";
import { ChainId } from "../config/constants";
import { ScreenNames } from "../navigation/ScreenNames";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import type { AppStackParamList } from "../navigation/types";
import { DHB_SALES_PAUSED } from "../libs/dhb-sales";
import TokenLaunchNotify from "../components/TokenLaunch/TokenLaunchNotify";

type WalletTab = "wallet" | "buy" | "stake" | "bridge" | "solana";

/**
 * The tabs the App Store build keeps: the wallet views, plus staking Tokens
 * once Tokens are sold through Apple (Tokens are bought from the wallet's
 * Buy sheet there, never the crypto Buy tab).
 */
const STOREFRONT_TABS: readonly WalletTab[] = IOS_TOKEN_STORE ? ["wallet", "solana", "stake"] : ["wallet", "solana"];

/**
 * The App Store build offers no buying, staking or bridging (config/storefront,
 * guideline 3.1.1). Its menus hide the wallet, but Settings → Assets,
 * notifications, deep links and Command Centre still open it, so whatever tab
 * they ask for, it opens on the overview there. Every tab change goes through
 * here too, not only the first.
 */
function storefrontTab(tab: WalletTab | undefined): WalletTab {
  const wanted = tab ?? "wallet";
  return DIGITAL_PURCHASES_ENABLED || STOREFRONT_TABS.includes(wanted) ? wanted : "wallet";
}

const TABS: { key: WalletTab; label: string; labelKey?: string; icon: IconName }[] = [
  { key: "wallet", get label() { return _translateCopy("copy.d1c9a01d57e9", { defaultValue: "Wallet" }); }, labelKey: "wallet.title", icon: "Wallet" },
  { key: "buy", get label() { return _translateCopy("copy.989bd871eac5", { defaultValue: "Buy tokens" }); }, labelKey: "upload.buyTokens", icon: "CreditCard" },
  { key: "stake", get label() { return _translateCopy("copy.8939aea8419b", { defaultValue: "Stake" }); }, icon: "Lock" },
  { key: "bridge", get label() { return _translateCopy("copy.3892e10346fd", { defaultValue: "Bridge" }); }, icon: "ArrowLeftRight" },
  { key: "solana", label: "Solana", icon: "Coins" },
];

/** The tabs the bar offers: all of them, or in the App Store build the wallet views. */
const VISIBLE_TABS = TABS.filter((tab) => storefrontTab(tab.key) === tab.key);

/**
 * While app tokens are on, tokens are one in-app balance: there is no Base or
 * BNB Chain balance to move, so the Bridge tab goes and asking for it opens
 * the wallet.
 */
const APP_TOKEN_TABS = VISIBLE_TABS.filter((tab) => tab.key !== "bridge");
const withoutBridge = (tab: WalletTab, appTokensOn: boolean): WalletTab => (appTokensOn && tab === "bridge" ? "wallet" : tab);

const DpayScreen: React.FC = () => {
  const { t } = useTranslation();
  // The KeyboardAvoidingView wraps the ScreenHeader too, so there is no chrome
  // above it beyond the root SafeAreaView's inset.
  const keyboardOffset = useKeyboardOffset();
  const { isSignedIn, needsUsername } = useAuthState();
  const allow = isSignedIn && !needsUsername;
  useGateToHome(allow);

  // Wallet opens its overview; purchase and staking shortcuts remain explicit.
  const route = useRoute<RouteProp<AppStackParamList, ScreenNames.Dpay>>();
  const appTokensOn = useAppTokensEnabled();
  const tabs = appTokensOn ? APP_TOKEN_TABS : VISIBLE_TABS;
  const [chosenTab, setActiveTabState] = useState<WalletTab>(
    storefrontTab(route.params?.initialTab),
  );
  // A banned account can see its wallet and take its stake out, nothing else.
  const { isBanned } = useBannedAccount();
  const openTab = withoutBridge(chosenTab, appTokensOn);
  const activeTab = isBanned && openTab !== "stake" ? "wallet" : openTab;
  const setActiveTab = useCallback((tab: WalletTab) => setActiveTabState(storefrontTab(tab)), []);

  // Re-select the tab when the drawer navigates to Dpay while it is already
  // mounted — React Navigation reuses the screen, so the initial state above
  // would otherwise be stale. Keyed on the params object rather than the tab
  // string: navigate() hands back a fresh object every call, so this still
  // fires when the user has since switched tabs by hand and taps the same
  // drawer entry again.
  const routeParams = route.params;
  useEffect(() => {
    setActiveTabState(storefrontTab(routeParams?.initialTab));
  }, [routeParams]);
  const [dataReady, setDataReady] = React.useState<boolean>(false);
  const [transfersTotal, setTransfersTotal] = React.useState<number | null>(null);
  const [supplyAmount, setSupplyAmount] = React.useState<number | null>(null);
  const [supplyData, setSupplyData] = React.useState<Record<string, Record<string, number>> | null>(null);
  const [initialPrice, setInitialPrice] = React.useState<number | null>(null);
  const POLL_INTERVAL_MS = 10000;

  const requestPrice = React.useCallback(async ({ currency, amount, tokenSymbol, chainId }: { currency: string; amount: number; tokenSymbol: string; chainId: number; }) => {
    try {
      const res: any = await getDpayPrice({ currency, amount, tokenSymbol, chainId });
      const data = res?.data ?? res?.result ?? res;
      const price = Number(data?.price ?? data?.tokenPrice ?? data?.value ?? 0);
      return Number.isFinite(price) && price > 0 ? price : null;
    } catch {
      return null;
    }
  }, []);

  const parseSupply = (supplyRes: any) => {
    try {
      const balanceRoot: any = supplyRes?.data?.balance || supplyRes?.balance || supplyRes?.data || null;
      if (balanceRoot && typeof balanceRoot === 'object') setSupplyData(balanceRoot);
      const baseKey = balanceRoot ? (balanceRoot[8453] ? 8453 : (balanceRoot['8453'] ? '8453' : null)) : null;
      const baseMap = baseKey != null ? balanceRoot?.[baseKey] : null;
      const dhbKey = baseMap ? (baseMap['DHB'] !== undefined ? 'DHB' : (baseMap['dhb'] !== undefined ? 'dhb' : undefined)) : undefined;
      const supVal = dhbKey ? Number(baseMap[dhbKey]) : undefined;
      if (DHB_SALES_PAUSED) setSupplyAmount(0);
      else if (Number.isFinite(supVal as number)) setSupplyAmount(supVal as number);
      else if (supVal === 0) setSupplyAmount(0);
    } catch {}
  };

  const parseTotal = (totalRes: any) => {
    try {
      const arr: any[] = totalRes?.data || totalRes?.result || (Array.isArray(totalRes) ? totalRes : []);
      if (Array.isArray(arr)) {
        const match = arr.find((it) => {
          const cid = Number((it?.chainId ?? it?.chainID ?? it?.chain)?.toString?.() || NaN);
          const sym = (it?.tokenSymbol ?? it?.symbol ?? '').toString();
          return cid === 8453 && sym.toUpperCase() === 'DHB';
        });
        const total = match?.total ?? match?.count ?? match?.value;
        if (typeof total === 'number') setTransfersTotal(total);
      }
    } catch {}
  };

  React.useEffect(() => {
    if (activeTab !== "buy" || dataReady || DHB_SALES_PAUSED) return;
    let cancelled = false;
    async function bootstrap() {
      try {
        const [supplyRes, totalRes] = await Promise.all([
          getSupply().catch((e) => { console.warn('[DpayScreen] getSupply failed', e?.message || e); return null; }),
          getSuccessTotal().catch((e) => { console.warn('[DpayScreen] getSuccessTotal failed', e?.message || e); return null; }),
        ]);
        parseSupply(supplyRes);
        parseTotal(totalRes);
        try {
          const p = await requestPrice({ currency: 'usd', amount: 10, tokenSymbol: 'DHB', chainId: ChainId.BASE_MAINNET });
          if (typeof p === 'number') setInitialPrice(p);
        } catch {}
      } finally {
        if (!cancelled) {
          setDataReady(true);
        }
      }
    }
    bootstrap();
    return () => { cancelled = true; };
  }, [activeTab, dataReady]);

  // Only while this screen is the one on screen. It used to be a bare
  // setInterval in the effect above, which kept two network calls every ten
  // seconds running under whatever screen was opened after it, for as long as
  // this one sat in the stack.
  useFocusedInterval(
    () => {
      void (async () => {
        try {
          const [supplyRes, totalRes] = await Promise.all([
            getSupply().catch(() => null),
            getSuccessTotal().catch(() => null),
          ]);
          parseSupply(supplyRes);
          parseTotal(totalRes);
        } catch {}
      })();
    },
    activeTab === "buy" && !DHB_SALES_PAUSED ? POLL_INTERVAL_MS : null,
    { catchUp: true },
  );

  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = React.useState(false);
  const onRefresh = React.useCallback(async () => {
    setRefreshing(true);
    try {
      if (activeTab === "stake") {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["app-tokens-config"] }),
          queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] }),
        ]);
        return;
      }
      const [supplyRes, totalRes] = await Promise.all([
        getSupply().catch(() => null),
        getSuccessTotal().catch(() => null),
      ]);
      parseSupply(supplyRes);
      parseTotal(totalRes);
      try {
        const p = await requestPrice({ currency: 'usd', amount: 10, tokenSymbol: 'DHB', chainId: ChainId.BASE_MAINNET });
        if (typeof p === 'number') setInitialPrice(p);
      } catch {}
    } finally {
      setRefreshing(false);
    }
  }, [activeTab, queryClient, requestPrice]);

  if (activeTab === "wallet") {
    return <WalletOverview onBuy={() => setActiveTab("buy")} onStake={() => setActiveTab("stake")} />;
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={keyboardOffset}
      className="flex-1 bg-theme-neutrals-900"
    >
      <ScreenHeader title={t(activeTab === "buy" ? "wallet.buy" : activeTab === "stake" ? (isBanned ? "staking.appUnstake" : "wallet.stake") : "wallet.title")} onBackPress={() => setActiveTab("wallet")} icon="buy" />
      <ScrollView
        className="flex-1 px-0"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: 16, paddingBottom: TAB_BAR_CONTENT_INSET + 16 }}
        refreshControl={<DeHubRefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#ffffff" />}
      >
        {/* Tab switcher */}
        {tabs.length > 1 && !isBanned && (
          <PageTabs<WalletTab>
            value={activeTab}
            onChange={setActiveTab}
            tabs={tabs.map((tab) => ({ id: tab.key, label: tab.labelKey ? t(tab.labelKey) : tab.label }))}
            style={{ paddingHorizontal: 16, paddingBottom: 16 }}
          />
        )}

        {/* Tab content */}
        {activeTab === "buy" && DIGITAL_PURCHASES_ENABLED && <PeerEstimate appTokens={appTokensOn} />}
        {activeTab === "buy" && !appTokensOn && DHB_SALES_PAUSED && <TokenLaunchNotify />}
        {activeTab === "buy" && !appTokensOn && !DHB_SALES_PAUSED && (
          <>
            <PageSection>
              <DpayInfoCards transfersTotal={transfersTotal ?? undefined} supplyAmount={supplyAmount ?? undefined} />
            </PageSection>
            <View className="px-4 py-3">
              <DpayTopUpForm initialPrice={initialPrice ?? undefined} supplyData={supplyData ?? undefined} />
            </View>
            <DpayTransactions />
            <DpayAbout />
          </>
        )}
        {activeTab === "stake" && (
          <PageSection>
            {isBanned && appTokensOn ? <AppTokenStaking unstakeOnly /> : <StakingTab />}
          </PageSection>
        )}
        {activeTab === "bridge" && (
          <PageSection>
            <BridgeTab />
          </PageSection>
        )}
        {activeTab === "solana" && (
          <PageSection>
            <SolanaTab />
          </PageSection>
        )}
      </ScrollView>
      <DeHubRefreshMark refreshing={refreshing} />
    </KeyboardAvoidingView>
  );
};

export default DpayScreen;
