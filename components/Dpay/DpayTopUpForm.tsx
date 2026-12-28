import { useTranslation as _useCopy } from 'react-i18next';
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import { DhbCoin } from "../common/DhbCoin";
import { Trans, useTranslation } from "react-i18next";
import React, { useEffect, useCallback, useMemo } from "react";
import { View, Text, TextInput, TouchableOpacity, Linking } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useUser } from "../../context/AuthContext";
import { miniAddress } from "../../libs/strings.util";
import PrimaryButton from "../ui/PrimaryButton";
import Dropdown from "../ui/Dropdown";
import AccentButtonGradient, { useKeyInk } from "../ui/AccentButtonGradient";
import { supportedCurrencies, ChainId } from "../../config/constants";
import { supportedNetworks } from "../../config/web3.constants";
import GlassModal from "../ui/GlassModal";
import { useDebounceCallback } from "../../hooks/useDebounceCallback";
import { dpayCreateOrder, getDpayPrice } from "../../services";
import { DHB_SALES_PAUSED } from "../../libs/dhb-sales";
import { toastError, toastSuccess } from "../../libs/toast";
import { WEBSITE_LINK, TERMS_OF_SERVICE_LINK } from "../../config/links";
import { openInApp } from "../../libs/links.utils";
import { theme } from "../../theme";
import { appScheme } from "../../config/web3.constants";
import DpayCheckoutStatus from "./DpayCheckoutStatus";
import { WebView } from "react-native-webview";
import env from "../../config/env";
import { FIELD_TEXT } from "../../theme/inputs";
import { sanitizeAmountInput } from "../../libs/amount-input";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_HAIRLINE, minimalFlat } from "../../theme/minimal";
// Auth signing not required here; apiClient handles auth via isAuthRequired

type DpayTopUpFormProps = {
  priceUsd?: number; // deprecated: dynamic pricing now
  initialPrice?: number | null;
  supplyData?: Record<string, Record<string, number>>;
  onRequestPrice?: (args: {
    currency: string;
    amount: number;
    tokenSymbol: string;
    chainId: number;
  }) => Promise<number | null>;
  embedded?: boolean;
  initialUsdAmount?: string;
  onDelivered?: () => void;
};

const DpayTopUpForm: React.FC<DpayTopUpFormProps> = ({
  priceUsd,
  initialPrice,
  supplyData,
  onRequestPrice,
  embedded = false,
  initialUsdAmount = "10",
  onDelivered,
}) => {
  const { t: _copy } = _useCopy();
  // Minimal: the form's card dissolves (fields and buttons keep their fill)
  // and the confirm sheet's grey dividers become the white hairline.
  const { isMinimal } = useAppTheme();
  const mLine = isMinimal ? { borderColor: MINIMAL_HAIRLINE } : undefined;
  const user = useUser() as any;
  const address: string | undefined = (user?.walletAddress || user?.address) as
    | string
    | undefined;
  const { t } = useTranslation();
  const keyInk = useKeyInk();
  const [amountUsd, setAmountUsd] = useSurfaceDraft<string>("components/Dpay/DpayTopUpForm.tsx:amountUsd", initialUsdAmount);
  const [checkoutSecret, setCheckoutSecret] = React.useState<string | null>(null);
  const [currency, setCurrency] = React.useState<string>("usd");
  const [chain, setChain] = React.useState<string>(
    String(ChainId.BASE_MAINNET)
  );
  const [tokenPrice, setTokenPrice] = React.useState<number | null>(
    initialPrice ?? null
  );
  const [loadingPrice, setLoadingPrice] = React.useState<boolean>(false);
  const [confirmOpen, setConfirmOpen] = React.useState<boolean>(false);
  const [termsAccepted, setTermsAccepted] = React.useState<boolean>(false);
  const [loadingCheckout, setLoadingCheckout] = React.useState<boolean>(false);
  const [statusVisible, setStatusVisible] = React.useState<boolean>(false);
  const [statusSid, setStatusSid] = React.useState<string | null>(null);
  const tokenSymbol = "DHB"; // backend symbol
  const displaySymbol = t("tip.tokensUnit");
  const onRequestPriceRef =
    React.useRef<DpayTopUpFormProps["onRequestPrice"]>(onRequestPrice);
  React.useEffect(() => {
    onRequestPriceRef.current = onRequestPrice;
  }, [onRequestPrice]);

  // Mount/Unmount traces
  React.useEffect(() => {
    // component mount/unmount
    return () => {};
  }, []);

  const currencyOptions = React.useMemo(
    () =>
      supportedCurrencies.map((c) => ({
        label: c.code.toUpperCase(),
        value: c.code,
        // disabled: c.code !== "usd", // restrict to USD for now; others coming soon
      })),
    []
  );

  const chainOptions = React.useMemo(() => {
    // Dpay is Base-only for now
    return supportedNetworks
      .filter((n: any) => n.chainId === ChainId.BASE_MAINNET)
      .map((n: any) => ({
        label: n.label || n.name || "Base",
        value: String(n.chainId),
      }));
  }, []);

  const approxReceive = React.useMemo(() => {
    const amt = parseFloat(amountUsd || "0");
    const price =
      typeof tokenPrice === "number"
        ? tokenPrice
        : typeof priceUsd === "number"
        ? priceUsd
        : 0;
    if (!Number.isFinite(amt) || !price || price <= 0) return "0";
    const gross = amt / price;
    const fee = gross * 0.1; // 10% fee
    const net = gross - fee;
    return Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(
      net
    );
  }, [amountUsd, tokenPrice, priceUsd]);

  // Derived numeric helpers
  const parsedAmount = React.useMemo(
    () => parseFloat(amountUsd || "0"),
    [amountUsd]
  );
  const computedPrice = React.useMemo(
    () =>
      typeof tokenPrice === "number"
        ? tokenPrice
        : typeof priceUsd === "number"
        ? priceUsd
        : 0,
    [tokenPrice, priceUsd]
  );
  const netTokens = React.useMemo(() => {
    if (
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      !computedPrice ||
      computedPrice <= 0
    )
      return 0;
    const gross = parsedAmount / computedPrice;
    return gross - gross * 0.1;
  }, [parsedAmount, computedPrice]);
  const supplyOnChain = React.useMemo(() => {
    if (!supplyData) return undefined as number | undefined;
    const keyA = (supplyData as any)?.[String(chain)];
    const keyB = (supplyData as any)?.[Number(chain) as any];
    const map = keyA ?? keyB;
    if (!map || typeof map !== "object") return undefined;
    const val = (map as any)?.DHB ?? (map as any)?.dhb;
    return typeof val === "number" ? val : undefined;
  }, [supplyData, chain]);
  const amountValidationError = React.useMemo(() => {
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0)
      return t("dpay.invalidAmountGtZero");
    if (parsedAmount < 0.5)
      return t("buyCoins.minDhbPurchase");
    // if (!computedPrice || computedPrice <= 0) return "Price unavailable. Try again shortly.";
    if (supplyOnChain === 0)
      return t("dpay.noSupply", { symbol: displaySymbol });
    if (typeof supplyOnChain === "number" && netTokens > supplyOnChain) {
      return t("dpay.noSupply", { symbol: displaySymbol });
    }
    return null;
  }, [parsedAmount, computedPrice, supplyOnChain, netTokens, displaySymbol, t]);

  const onChangeAmount = React.useCallback((txt: string) => {
    setAmountUsd(sanitizeAmountInput(txt, 2));
  }, [setAmountUsd]);

  const onChangeCurrency = React.useCallback((val: string) => {
    setCurrency(val);
  }, []);

  const onChangeChain = React.useCallback((val: string) => {
    setChain(val);
  }, []);

  const fetchPrice = React.useCallback(async () => {
    const amt = parseFloat(amountUsd || "0");
    if (!Number.isFinite(amt) || amt <= 0) {
      setTokenPrice(null);
      return;
    }
    try {
      setLoadingPrice(true);
      // Prefer screen-provided fetch (lifted to DpayScreen), fallback to local service call
      let price: number | null = null;
      if (onRequestPriceRef.current) {
        try {
          const fetched = await onRequestPriceRef.current({
            currency,
            amount: amt,
            tokenSymbol,
            chainId: Number(chain),
          });
          if (typeof fetched === "number") price = fetched;
        } catch {}
      }
      if (price == null) {
        const res: any = await getDpayPrice({
          currency,
          tokenSymbol,
          amount: amt,
          chainId: Number(chain),
        });
        const data = res?.data ?? res?.result ?? res;
        price = Number(data?.price ?? data?.tokenPrice ?? data?.value ?? 0);
      }
      setTokenPrice(
        Number.isFinite(price as number) && (price as number) > 0
          ? (price as number)
          : null
      );
    } catch (e) {
      setTokenPrice(null);
      // Silent failure here to avoid spam; users will see "Loading..."
    } finally {
      setLoadingPrice(false);
    }
  }, [amountUsd, currency, chain]);

  const debouncedFetchPrice = useDebounceCallback(fetchPrice, 400);

  React.useEffect(() => {
    debouncedFetchPrice();
  }, [debouncedFetchPrice, amountUsd, currency, chain]);

  React.useEffect(() => {
    // seed initial price from prop
    if (typeof initialPrice === "number") setTokenPrice(initialPrice);
  }, [initialPrice]);

  const onOpenConfirm = React.useCallback(() => {
    if (amountValidationError) {
      toastError(amountValidationError);
      return;
    }
    if (!address) {
      toastError(t("auth.signInToContinue"));
      return;
    }
    setConfirmOpen(true);
  }, [address, amountValidationError]);

  const onCloseConfirm = React.useCallback(() => {
    setConfirmOpen(false);
    // Reset checkout/status flow so next attempt starts fresh
    setStatusVisible(false);
    setStatusSid(null);
    setCheckoutSecret(null);
    setLoadingCheckout(false);
    setTermsAccepted(false);
  }, []);

  const toggleTerms = React.useCallback(() => {
    setTermsAccepted((v) => {
      const next = !v;
      return next;
    });
  }, []);

  const onBuyNow = React.useCallback(() => {
    if (DHB_SALES_PAUSED) return;
    onOpenConfirm();
  }, [onOpenConfirm]);

  const onConfirmCheckout = React.useCallback(async () => {
    if (!address) {
      toastError(t("auth.signInToContinue"));
      return;
    }
    if (!termsAccepted) {
      toastError(t("dpay.acceptTermsFirst"));
      return;
    }
    const amt = parseFloat(amountUsd || "0");
    if (Number.isFinite(amt) && amt > 0 && amt < 0.5) {
      toastError(t("buyCoins.minDhbPurchase"));
      return;
    }
    const price =
      typeof tokenPrice === "number"
        ? tokenPrice
        : typeof priceUsd === "number"
        ? priceUsd
        : 0;
    if (
      !Number.isFinite(amt) ||
      amt < 0.5 ||
      !Number.isFinite(price) ||
      price <= 0
    ) {
      toastError(t("dpay.enterValidAmount"));
      return;
    }
    // Supply checks
    try {
      if (supplyData) {
      const chainSupplyRoot =
        supplyData?.[String(chain)] ||
        supplyData?.[Number(chain) as any] ||
        supplyData;
      const chainSupplyMap: Record<string, number> | undefined =
        (chainSupplyRoot && (chainSupplyRoot as any)[String(chain)]) ||
        (chainSupplyRoot && (chainSupplyRoot as any)[Number(chain) as any]) ||
        (typeof chainSupplyRoot === "object"
          ? (chainSupplyRoot as any)
          : undefined);
      const supplyOnChain = chainSupplyMap
        ? chainSupplyMap["DHB"] ?? chainSupplyMap["dhb"] ?? 0
        : 0;
      const gross = amt / price;
      const net = gross - gross * 0.1;
      if (supplyOnChain === 0) {
        toastError(
          t("dpay.noSupply", { symbol: displaySymbol })
        );
        return;
      }
      if (supplyOnChain <= net) {
        toastError(
          t("dpay.insufficientSupply", { symbol: displaySymbol, available: supplyOnChain })
        );
        return;
      }
      }
    } catch {}

    setLoadingCheckout(true);
    try {
      const gross =
        parseFloat(amountUsd || "0") / (tokenPrice || priceUsd || 1);
      const tokensToReceive = gross - gross * 0.1;

      const payload = {
        chainId: Number(chain),
        address,
        receiverAddress: address,
        amount: parseFloat(amountUsd || "0"),
        tokensToReceive,
        tokenSymbol,
        currency,
        redirect: embedded
          ? `${WEBSITE_LINK}/app/buy?gift_payment=return&session_id={CHECKOUT_SESSION_ID}`
          : `${appScheme}://dpay-result`,
        embedded,
        termsAndServicesAccepted: termsAccepted,
      } as const;


      const res: any = await dpayCreateOrder(payload);
      const data = res?.data ?? res?.result ?? res ?? {};
      const sessionId: string | undefined = data?.sessionId || data?.id;
      const redirectUrl: string | undefined =
        data?.url || data?.redirectUrl || data?.checkoutUrl;
      const clientSecret: string | undefined = data?.clientSecret;

      // Keep modal open and show status component; seed with sessionId if present
      if (sessionId) setStatusSid(sessionId);
      if (embedded && clientSecret) {
        setCheckoutSecret(clientSecret);
      } else if (embedded) {
        toastError(t("dpay.checkoutUnavailable"));
        return;
      } else if (redirectUrl) {
        await openInApp(redirectUrl);
        toastSuccess(t("dpay.redirecting"));
      } else {
        toastError(t("dpay.checkoutUnavailable"));
      }

      setStatusVisible(true);
    } catch (e) {
      toastError(e, t("common.somethingWentWrong"));
    } finally {
      setLoadingCheckout(false);
      // Do not close modal; await deep link and polling
    }
  }, [
    address,
    termsAccepted,
    amountUsd,
    tokenPrice,
    priceUsd,
    chain,
    currency,
    embedded,
    supplyData,
    displaySymbol,
    t,
  ]);

  const checkoutHtml = React.useMemo(() => {
    if (!checkoutSecret || !env.STRIPE_PUBLISHABLE_KEY) return '';
    const key = JSON.stringify(env.STRIPE_PUBLISHABLE_KEY).replace(/</g, '\\u003c');
    const secret = JSON.stringify(checkoutSecret).replace(/</g, '\\u003c');
    return `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><script src="https://js.stripe.com/v3/"></script><div id="checkout"></div><script>(async()=>{try{const stripe=Stripe(${key});const checkout=await stripe.initEmbeddedCheckout({clientSecret:${secret},onComplete:()=>window.ReactNativeWebView.postMessage('complete')});checkout.mount('#checkout')}catch(e){window.ReactNativeWebView.postMessage('error:'+String(e.message||e))}})();</script>`;
  }, [checkoutSecret]);

  return (
    <View className="bg-theme-neutrals-800 rounded-xl p-5 border border-theme-neutrals-700/60" style={isMinimal ? minimalFlat : undefined}>
      <Text className="text-white text-xl font-semibold mb-1">{t("dpay.topUp")}</Text>
      <Text className="text-gray-300 text-[11px] mb-4">
        {t("dpay.topUpSubtitle")}
      </Text>

      <View className="mb-3">
        <Text className="text-gray-400 text-[11px] mb-1">{t("dpay.selectCurrency")}</Text>
        <Dropdown
          value={currency}
          onChange={onChangeCurrency}
          placeholder={t("dpay.chooseCurrency")}
          options={currencyOptions}
        />
        <View className="flex-row items-center justify-between mt-2">
          <Text className="text-gray-400 text-[11px]">{t("dpay.currentPrice", { symbol: displaySymbol })}</Text>
          <Text className="text-white text-sm tracking-wide">
            {typeof tokenPrice === "number"
              ? `${tokenPrice.toFixed(7)} ${currency.toUpperCase()}`
              : loadingPrice
              ? _copy("copy.47d2a515ef2f", { defaultValue: "Loading..." })
              : priceUsd
              ? `${priceUsd.toFixed?.(7) ?? priceUsd} ${currency.toUpperCase()}`
              : "—"}
          </Text>
        </View>
      </View>

      <View className="mb-3">
        <Text className="text-gray-400 text-[11px] mb-1">{_copy("copy.f4d5e6f2c7ac", { defaultValue: "Amount [" })}{currency.toUpperCase()}]
        </Text>
        <View className="h-11 px-3 rounded-[12px] border border-white/10 bg-white/5 flex-row items-center">
          <Ionicons name="cash-outline" size={16} color="#A1A1AA" />
          <TextInput
            value={amountUsd}
            onChangeText={onChangeAmount}
            keyboardType="decimal-pad"
            placeholder="10"
            placeholderTextColor="#9CA3AF"
            className="flex-1 text-white text-base ml-2"
            style={FIELD_TEXT}
          />
        </View>
        {amountValidationError ? (
          <Text className="text-white/80 text-[11px] mt-1">
            {amountValidationError}
          </Text>
        ) : null}
      </View>

      <View className="mb-3">
        <Text className="text-gray-400 text-[11px] mb-1">{t("dpay.walletAddress")}</Text>
        <View className="h-11 px-3 rounded-lg bg-zinc-900 border border-zinc-800 flex-row items-center">
          <Ionicons name="wallet-outline" size={16} color="#A1A1AA" />
          <Text className="text-white text-sm ml-2">
            {miniAddress(
              address || "0x0000000000000000000000000000000000000000"
            )}
          </Text>
        </View>
      </View>

      <View className="mb-3">
        <Text className="text-gray-400 text-[11px] mb-1">{t("dpay.selectChain")}</Text>
        <Dropdown
          value={chain}
          onChange={onChangeChain}
          placeholder={t("dpay.chooseChain")}
          options={chainOptions}
        />
      </View>

      <View className="flex-row items-center mb-4">
        <Ionicons name="receipt-outline" size={14} color="#A1A1AA" />
        <Text className="text-gray-300 text-[11px] ml-2">{_copy("copy.bffcf3708842", { defaultValue: "You’ll receive approximately" })}{" "}
          <Text className="text-white font-semibold">
            {approxReceive} <DhbCoin />
          </Text>
        </Text>
      </View>

      <AccentButtonGradient inked>
        <TouchableOpacity
          onPress={onBuyNow}
          disabled={
            DHB_SALES_PAUSED || loadingCheckout || !!amountValidationError || !address || loadingPrice
          }
          activeOpacity={0.8}
          className={`py-3 rounded-xl items-center ${
            DHB_SALES_PAUSED || loadingCheckout || !!amountValidationError || !address || loadingPrice
              ? "opacity-50"
              : ""
          }`}
        >
          <Text className="font-semibold" style={{ color: keyInk }}>
            {DHB_SALES_PAUSED ? t("stores.soldOut") : loadingCheckout ? t("buyCoins.processing") : t("liveShop.buyNow")}
          </Text>
        </TouchableOpacity>
      </AccentButtonGradient>

      <GlassModal
        visible={confirmOpen}
        onClose={onCloseConfirm}
        presentation={embedded ? "bottom" : "center"}
        maxHeight={embedded ? "90%" : undefined}
        backdropScope="panel"
      >
        <View className="p-5">
          {!statusVisible ? (
            <>
              <Text className="text-white text-2xl font-semibold text-center mb-4">
                {t("dpay.confirmPurchase")}
              </Text>

              <View className="border-t border-theme-neutrals-700/60" style={mLine}>
                <View className="flex-row items-center justify-between py-3 border-b border-theme-neutrals-700/60" style={mLine}>
                  <Text className="text-gray-300 text-sm">
                    {t("dpay.amountIn", { currency: currency.toUpperCase() })}
                  </Text>
                  <Text className="text-white text-sm font-semibold">
                    {parseFloat(amountUsd || "0").toFixed(2)} [
                    {currency.toUpperCase()}]
                  </Text>
                </View>
                <View className="flex-row items-center justify-between py-3 border-b border-theme-neutrals-700/60" style={mLine}>
                  <Text className="text-gray-300 text-sm">
                    {t("dpay.approxReceive", { symbol: displaySymbol })}
                  </Text>
                  <Text className="text-white text-sm font-semibold">
                    {approxReceive}
                  </Text>
                </View>
                <View className="flex-row items-center justify-between py-3 border-b border-theme-neutrals-700/60" style={mLine}>
                  <Text className="text-gray-300 text-sm">{t("dpay.walletAddress")}</Text>
                  <Text className="text-white text-sm font-semibold">
                    {miniAddress(address || "")}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                onPress={toggleTerms}
                activeOpacity={0.9}
                className="flex-row items-center mt-4"
              >
                <Ionicons
                  name={termsAccepted ? "checkbox" : "square-outline"}
                  size={18}
                  color={termsAccepted ? theme.colors.accent : "#9CA3AF"}
                />
                <Text className="text-gray-300 text-xs ml-2">
                  <Trans
                    i18nKey="dpay.acceptTerms"
                    components={{
                      terms: (
                        <Text
                          onPress={() => openInApp(TERMS_OF_SERVICE_LINK)}
                          className="text-white font-semibold underline"
                        />
                      ),
                    }}
                  />
                </Text>
              </TouchableOpacity>

              <View className="flex-row mt-5">
                <View className="flex-1 mr-2">
                  <TouchableOpacity
                    onPress={onCloseConfirm}
                    activeOpacity={0.9}
                    className="rounded-xl bg-theme-neutrals-800 border border-theme-neutrals-700 py-3 items-center"
                  >
                    <Text className="text-white text-sm font-semibold">
                      {t("common.cancel")}
                    </Text>
                  </TouchableOpacity>
                </View>
                <View className="flex-1 ml-2">
                  <PrimaryButton
                    title={loadingCheckout ? _copy("copy.f40a853e58a1", { defaultValue: "Processing..." }) : _copy("copy.f47bd0deae98", { defaultValue: "Confirm & pay" })}
                    onPress={onConfirmCheckout}
                    disabled={loadingCheckout}
                  />
                </View>
              </View>
            </>
          ) : checkoutSecret ? (
            <View style={{ height: 560 }}>
              <WebView
                source={{ html: checkoutHtml, baseUrl: "https://dehub.io" }}
                originWhitelist={["https://*", `${appScheme}://*`]}
                onMessage={(event) => {
                  if (event.nativeEvent.data === 'complete') setCheckoutSecret(null);
                  else if (event.nativeEvent.data.startsWith('error:')) toastError(event.nativeEvent.data.slice(6));
                }}
                onShouldStartLoadWithRequest={(request) => {
                  if (request.url.includes('gift_payment=return') || request.url.startsWith(`${appScheme}://dpay-result`)) {
                    setCheckoutSecret(null);
                    return false;
                  }
                  return true;
                }}
              />
            </View>
          ) : (
            <DpayCheckoutStatus
              address={address as string}
              chainId={Number(chain)}
              tokenSymbol={tokenSymbol}
              initialSid={statusSid}
              onClose={onCloseConfirm}
              onCompleted={onDelivered}
            />
          )}
        </View>
      </GlassModal>
    </View>
  );
};

export default DpayTopUpForm;
