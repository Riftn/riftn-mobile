import { tokenLabel } from '../../libs/token-label';
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import SkeletonBlock from '../Feed/SkeletonBlock';
import { DhbCoin } from "../common/DhbCoin";
import React, { useCallback, useMemo, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, Image } from "react-native";
import MediaActionIcon from "../ui/MediaActionIcon";
import InfoTooltip from "../ui/InfoTooltip";
import dhbIcon from "../../assets/web-icons/dehub-coin.png";
import usdcIcon from "../../assets/tokens/USDC.png";
import usdtIcon from "../../assets/tokens/USDT.png";
import ethIcon from "../../assets/chains/base-icon.png";
import bnbIcon from "../../assets/chains/bnb-icon.png";
import { useUser, useAuthState, useProvider } from "../../context/AuthContext";
import { useFocusedInterval } from "../../hooks/useFocusedInterval";
import { ChainId } from "../../config/constants";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import { toastError, toastInfo, toastSuccess } from "../../libs";
import { formatCompactNumber } from "../../libs/numbers.util";
import {
  dhbBreakdown as computeDhbBreakdown,
  dhbPosition as computeDhbPosition,
} from "../../libs/dhb-position";
import TransferModal from "../Transfer/TransferModal";
import { AppTokenHistorySheet, AppTokenSendSheet } from "../Wallet/AppTokenSheets";
import { useAppTokens, useAppTokensEnabled } from "../../hooks/useAppTokens";
import ArcSendSheet from "../Wallet/ArcSendSheet";
import TradeSheet from "../Wallet/TradeSheet";
import arcIcon from "../../assets/chains/arc-icon.png";
import { getArcUsdcBalance } from "../../libs/arc-wallet";
import { useTranslation } from "react-i18next";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSubscriptionCredits } from "../../hooks/useSubscriptionCredits";
import Icon from "../ui/Icon";
import { FIELD_TEXT } from "../../theme/inputs";

const ASSET_NAMES: Record<string, string> = {
  DHB: "Riftn",
  ETH: "Ethereum",
  BNB: "BNB",
  USDC: "USD Coin",
  USDT: "Tether",
};

/** Shimmering placeholder shown while balances load for the first time. */
const BalanceSkeleton: React.FC = () => (
  <SkeletonBlock className="w-16 h-5 rounded-md overflow-hidden">
    <Animated.View
      entering={FadeIn.duration(600)}
      exiting={FadeOut.duration(300)}
      className="w-full h-full opacity-40"
    />
  </SkeletonBlock>
);

const ProfileAssets = ({ searchable = false }: { searchable?: boolean }) => {
  const user = useUser();
  const { balancesLoading } = useAuthState();
  const { chainId } = useProvider();
  const navigation = useNavigation<any>();
  const [showDHBOptions, setShowDHBOptions] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [searchQuery, setSearchQuery] = useSurfaceDraft("components/Profile/ProfileAssets.tsx:searchQuery", "");
  const { data: subscriptionCredits } = useSubscriptionCredits();
  // App tokens: when the server switches them on, DHB is the in-app balance
  // and Transfer moves app tokens only, never onchain.
  const appTokensOn = useAppTokensEnabled();
  const { data: appTokens } = useAppTokens(appTokensOn);
  const [appSendOpen, setAppSendOpen] = useState(false);
  const [appHistoryOpen, setAppHistoryOpen] = useState(false);

  const mountedRef = React.useRef(true);
  React.useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // USDC on Arc lives outside the active-chain balances: Arc is never the
  // active chain, so it is read directly and shown whenever there is any.
  const sessionAddress = (user?.walletAddress || user?.address || "") as string;
  const [arcUsdc, setArcUsdc] = useState(0);
  const [arcSendOpen, setArcSendOpen] = useState(false);
  const refreshArcUsdc = useCallback(() => {
    if (!sessionAddress) return;
    getArcUsdcBalance(sessionAddress)
      .then((value) => { if (mountedRef.current) setArcUsdc(value); })
      .catch(() => { /* an Arc RPC hiccup must not affect the other balances */ });
  }, [sessionAddress]);
  React.useEffect(() => { refreshArcUsdc(); }, [refreshArcUsdc]);
  useFocusedInterval(refreshArcUsdc, 60_000, { catchUp: true });

  const walletBalances =
    (user?.tokenBalances as Record<string, number> | undefined) || {};

  // True when we have NEVER received real balance data yet.
  // Once any token value is populated (even 0 after a fetch), this becomes false
  // because fetchAndStoreBalances always writes at least {}. tokenBalances being
  // `undefined` means no fetch has completed.
  const isInitialLoad = useMemo(
    () => !user?.tokenBalances || Object.keys(user.tokenBalances).length === 0,
    [user?.tokenBalances]
  );

  // Show skeleton only on the very first fetch — never during background refreshes
  // when we already have data to display.
  // Also show skeleton if balances have never loaded yet (provider not ready).
  const showSkeleton = isInitialLoad && balancesLoading;

  /**
   * DHB is a position, not a chain balance — held plus staked, across Base and
   * BNB at once. The rules live in libs/dhb-position.ts so the Settings row
   * cannot drift from this one; the (i) above breaks the sum down per chain.
   */
  const dhbBreakdown = useMemo(() => computeDhbBreakdown(user), [user]);

  const dhbPosition = useMemo(
    // Nothing from the server yet — the liquid balance is all we can stand behind.
    () => computeDhbPosition(user, walletBalances["DHB"] ?? 0),
    [user, walletBalances],
  );

  const assets = useMemo(() => {
    const isBase = chainId === 8453; // ChainId.BASE_MAINNET
    const isBNB = chainId === 56; // ChainId.BSC_MAINNET
    const nativeSymbol = isBNB ? "BNB" : "ETH";
    const order: Array<"DHB" | "USDC" | "USDT" | "ETH" | "BNB"> = [
      "DHB",
      "USDC",
      "USDT",
      nativeSymbol as any,
    ];
    const iconMap: Record<string, any> = {
      DHB: dhbIcon,
      USDC: usdcIcon,
      USDT: usdtIcon,
      ETH: ethIcon,
      BNB: bnbIcon,
    };
    return order.map((symbol) => {
      const isNative = symbol === "ETH" || symbol === "BNB";
      // Fallback: if store still uses 'ETH' key for native on BNB, read it
      const balance = isNative
        ? walletBalances[symbol] ?? walletBalances["ETH"] ?? 0
        : walletBalances[symbol] ?? 0;
      return {
        name: symbol,
        balance: symbol === "DHB" ? (appTokensOn ? Number(appTokens?.balance ?? 0) : dhbPosition) : balance,
        icon: iconMap[symbol] || dhbIcon,
        hasActions: symbol === "DHB",
      };
    });
  }, [walletBalances, chainId, dhbPosition, appTokensOn, appTokens?.balance]);

  const { t } = useTranslation();
  const query = searchable ? searchQuery.trim().toLowerCase() : "";
  const matchesAsset = (name: string) => name.toLowerCase().includes(query);
  const filteredAssets = assets.filter(asset => matchesAsset(`${asset.name} ${ASSET_NAMES[asset.name] ?? ""}`));
  const showArc = arcUsdc > 0 && matchesAsset(`USDC USD Coin Arc ${t("assets.arcUsdc")}`);
  const showSubscription = !!subscriptionCredits && subscriptionCredits.tokens > 0 && matchesAsset(t("credits.subscriptionTokens"));
  const [transferOpen, setTransferOpen] = useState(false);
  const [tradeOpen, setTradeOpen] = useState(false);
  const dhbActions = appTokensOn
    ? [
        { key: "transfer", label: t("commandCentre.transfer"), disabled: false },
        { key: "history", label: t("appTokens.history"), disabled: false },
      ]
    : DIGITAL_PURCHASES_ENABLED
    ? [
        { key: "topUp", label: t("assets.topUp"), subtitle: undefined, disabled: false },
        { key: "sell", label: t("wallet.trade"), subtitle: undefined, disabled: false },
        { key: "bridge", label: t("assets.bridge"), subtitle: t("assets.comingSoon"), disabled: true },
        { key: "transfer", label: t("commandCentre.transfer"), disabled: false },
      ]
    // The App Store build offers no buying or trading (3.1.1, 3.1.5).
    : [{ key: "transfer", label: t("commandCentre.transfer"), disabled: false }];

  const handleTopUp = React.useCallback(() => {
    navigation.navigate(ScreenNames.Dpay, { initialTab: "buy" });
  }, [chainId, navigation, t]);

  const toggleDHBOptions = () => {
    setShowDHBOptions((prev) => !prev);
  };


  return (
    <View className={`mx-4 ${searchable ? "mb-4" : "my-3"} bg-theme-neutrals-800 rounded-xl p-4 relative`}>
      <View className="flex-row items-center justify-between mb-4">
        <Text className="text-base text-white font-semibold">{t("assets.title")}</Text>
        <InfoTooltip
          open={showInfo}
          onOpenChange={setShowInfo}
          triggerClassName="pl-3"
        >
          {!appTokensOn && (
            <Text className="text-xs leading-5 text-white">
              {t("assets.dhbPositionNote")}
            </Text>
          )}

          {!appTokensOn && dhbBreakdown.rows.length > 0 && (
            <View className="mt-2 border-t border-white/10 pt-2">
              {dhbBreakdown.rows.map((row) => (
                <View key={row.chain} className="mb-1">
                  <Text className="text-[11px] text-white/60 mb-0.5">{row.chain}</Text>
                  <View className="flex-row justify-between">
                    <Text className="text-[11px] text-white/80">{t("assets.held")}</Text>
                    <Text className="text-[11px] text-white">
                      {formatCompactNumber(row.wallet)} <DhbCoin />
                    </Text>
                  </View>
                  <View className="flex-row justify-between">
                    <Text className="text-[11px] text-white/80">{t("assets.staked")}</Text>
                    <Text className="text-[11px] text-white">
                      {formatCompactNumber(row.staked)} <DhbCoin />
                    </Text>
                  </View>
                </View>
              ))}
              <View className="flex-row justify-between border-t border-white/10 pt-1 mt-1">
                <Text className="text-[11px] text-white font-semibold">{t("earnings.total")}</Text>
                <Text className="text-[11px] text-white font-semibold">
                  {formatCompactNumber(dhbPosition)} <DhbCoin />
                </Text>
              </View>
              <Text className="text-[10px] leading-4 text-white/50 mt-1">
                {t("assets.stakedIncludesUnstaking")}
              </Text>
            </View>
          )}

          <Text className={`text-xs leading-5 text-white${appTokensOn ? "" : " mt-2"}`}>
            {(() => {
              const isBase = chainId === ChainId.BASE_MAINNET;
              const isBNB = chainId === ChainId.BSC_MAINNET;
              const netName = isBase
                ? "Base"
                : isBNB
                ? "BNB Chain"
                : t("copy.f68ce866a5b4", { defaultValue: "Chain {{value1}}", value1: chainId ?? "N/A" });
              const gasSym = isBase ? "ETH" : isBNB ? "BNB" : "ETH";
              return t("assets.otherBalancesNote", {
                network: netName,
                chainId: chainId ?? "N/A",
                gas: gasSym,
              });
            })()}
          </Text>
          <View className="flex-row justify-end mt-2">
            <TouchableOpacity
              onPress={() => setShowInfo(false)}
              className="px-2 py-1 rounded bg-zinc-800"
            >
              <Text className="text-[11px] text-white font-medium">{t("assets.gotIt")}</Text>
            </TouchableOpacity>
          </View>
        </InfoTooltip>
      </View>

      {searchable && (
        <View className="h-11 mb-4 flex-row items-center gap-2 bg-theme-neutrals-700 rounded-xl px-3">
          <Icon name="Search" size={16} color="#8B8D90" />
          <TextInput
            accessibilityLabel={t("wallet.searchTokens")}
            placeholder={t("wallet.searchTokens")}
            placeholderTextColor="#8B8D90"
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            className="flex-1 min-w-0 h-full text-white text-sm"
            style={FIELD_TEXT}
          />
        </View>
      )}
      {filteredAssets.length === 0 && !showArc && !showSubscription && (
        <Text className="text-sm text-theme-neutrals-400 text-center py-4">{t("common.noResults")}</Text>
      )}
      {filteredAssets.map((asset) => (
        <View key={asset.name} className="mb-1">
          <View className="flex-row items-center justify-between gap-3 py-3">
            <TouchableOpacity
              className="flex-row items-center flex-1"
              onPress={asset.hasActions ? toggleDHBOptions : undefined}
            >
              <Image
                source={asset.icon}
                className="w-8 h-8 rounded-full mr-3"
              />
              <Text className="text-lg text-white">{tokenLabel(asset.name)}</Text>
              {asset.hasActions && (
                <MediaActionIcon
                  name={showDHBOptions ? "chevron-down" : "chevron-forward"}
                  size={14}
                  color="#A1A1AA"
                  className="ml-1"
                />
              )}
            </TouchableOpacity>
            {showSkeleton ? (
              <BalanceSkeleton />
            ) : (
              <Text className="text-lg text-gray-300">
                {isInitialLoad && asset.name !== "DHB" ? "—" : formatCompactNumber(Number(asset.balance || 0))}
              </Text>
            )}
          </View>

          {asset.hasActions && showDHBOptions && (
            <View className="mt-3 mb-2 flex-row gap-2">
              {dhbActions.map((action) => (
                <TouchableOpacity
                  key={action.key}
                  className={`py-3 px-2 rounded-xl flex-1 min-w-0 ${
                    action.disabled ? "bg-theme-neutrals-800" : "bg-theme-neutrals-700"
                  }`}
                  onPress={
                    action.disabled
                      ? undefined
                      : action.key === "topUp"
                      ? handleTopUp
                      : action.key === "sell"
                      ? () => setTradeOpen(true)
                      : action.key === "transfer"
                      ? () => (appTokensOn ? setAppSendOpen(true) : setTransferOpen(true))
                      : action.key === "history"
                      ? () => setAppHistoryOpen(true)
                      : undefined
                  }
                  disabled={action.disabled}
                >
                  <View className="items-center">
                    {action.key === "sell" && (
                      <MediaActionIcon name="stats-chart-outline" size={18} color="#FFFFFF" className="mb-1" />
                    )}
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      className={`text-xs ${
                        action.disabled ? "text-gray-500" : "text-white"
                      }`}
                    >
                      {action.label}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
      ))}
      {showArc && (
        <View className="mb-1">
          <View className="flex-row items-center justify-between gap-3 py-3">
            <View className="flex-row items-center flex-1">
              <View className="mr-3">
                <Image source={usdcIcon} className="w-8 h-8 rounded-full" />
                <Image source={arcIcon} className="w-4 h-4 rounded absolute -bottom-0.5 -right-0.5" />
              </View>
              <Text className="text-lg text-white">{t("assets.arcUsdc")}</Text>
            </View>
            <Text className="text-lg text-gray-300">{formatCompactNumber(arcUsdc)}</Text>
          </View>
          <TouchableOpacity
            onPress={() => setArcSendOpen(true)}
            className="ml-11 mb-2 py-2 px-3 rounded-xl bg-theme-neutrals-700 self-start"
          >
            <Text className="text-xs text-white">{t("assets.send")}</Text>
          </TouchableOpacity>
        </View>
      )}
      {/* Subscription tokens count like tokens but hold their dollar value and
          only spend on AI generation, so every way out says so. */}
      {showSubscription && subscriptionCredits && (
        <View className="mb-1">
          <View className="flex-row items-center justify-between gap-3 py-3">
            <View className="flex-row items-center flex-1">
              <View className="mr-3">
                <Image source={dhbIcon} className="w-8 h-8 rounded-full" />
                <View className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-black items-center justify-center">
                  <MediaActionIcon name="lock-closed" size={9} color="#FFFFFF" />
                </View>
              </View>
              <View className="flex-1">
                <Text className="text-lg text-white">{t("credits.subscriptionTokens")}</Text>
                <Text className="text-[11px] text-white/50">{t("credits.subscriptionTokensOnly")}</Text>
              </View>
            </View>
            <View className="items-end">
              <Text className="text-lg text-gray-300">{formatCompactNumber(subscriptionCredits.tokens)}</Text>
              <Text className="text-[11px] text-white/50">
                ≈ {subscriptionCredits.usd.toLocaleString(undefined, { style: "currency", currency: "USD" })} USD
              </Text>
            </View>
          </View>
          <View className="mt-3 mb-2 flex-row gap-2">
            {(["send", "trade", "withdraw"] as const).map((key) => (
              <TouchableOpacity
                key={key}
                className="py-3 px-2 rounded-xl flex-1 min-w-0 bg-theme-neutrals-700"
                onPress={() => toastInfo(t("credits.untradableTokens"))}
              >
                <Text className="text-xs text-white text-center">
                  {key === "send" ? t("assets.send") : key === "trade" ? t("wallet.trade") : t("credits.withdraw")}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}
      <TransferModal open={transferOpen} onOpenChange={setTransferOpen} />
      {appTokensOn && <AppTokenSendSheet open={appSendOpen} onClose={() => setAppSendOpen(false)} />}
      {appTokensOn && <AppTokenHistorySheet open={appHistoryOpen} onClose={() => setAppHistoryOpen(false)} onSend={() => setAppSendOpen(true)} />}
      <TradeSheet visible={tradeOpen} onClose={() => setTradeOpen(false)} address={sessionAddress} />
      {!!sessionAddress && (
        <ArcSendSheet
          open={arcSendOpen}
          onClose={() => setArcSendOpen(false)}
          address={sessionAddress}
          balance={arcUsdc}
          onSent={refreshArcUsdc}
        />
      )}
    </View>
  );
};

export default ProfileAssets;
