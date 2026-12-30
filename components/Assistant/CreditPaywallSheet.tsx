import { useTranslation as _useCopy } from 'react-i18next';
import { useSheetClosed } from '../../hooks/useSheetClosed';
/**
 * The paywall in front of every paid generation.
 * ==============================================
 * One sheet standing in for web's three modals (`ImagePaywallModal`,
 * `VideoPaywallModal`, `AiToolPaywallModal`) — they differ only in title, model
 * list and quote kind, and the money logic underneath has to be identical
 * everywhere or one of them ends up charging differently from the others.
 *
 * How it works:
 *
 *  - The price comes from the server (`ai-quote`), not from a local cost table
 *    times a hardcoded markup. The figure shown is the figure that is charged.
 *  - Confirming signs one DHB transfer for that exact price and hands the hash
 *    to the generate call, which verifies it on chain before it spends
 *    anything with a provider. There is no credit balance in between.
 *  - A wallet short of the price says so and offers to buy, instead of
 *    offering a payment that cannot succeed.
 */

import { AvatarCreditPaywallSheet } from './AvatarCreditPaywallSheet';
import { DhbCoin } from "../common/DhbCoin";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  useWindowDimensions,
  Image,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import DraggableSheet, { SheetScrollView } from "../ui/DraggableSheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '../ui/Icon';
import { useJobQuote, useJobPayment, useFreeImages, creditsCoverPrice } from '../../hooks/useAiPayment';
import { useYieldToWalletUnlock } from '../../hooks/useYieldToWalletUnlock';
import { formatDhb, indicativeDhb, withMarkup } from '../../config/ai-models.constants';
import type { AiJobKind, AiQuoteRequest } from '../../services/ai.service';
import { confirmQuotedJob } from '../../libs/confirmJobQuote';
import { ScreenNames } from '../../navigation/ScreenNames';
import { toastError, toastInfo, toastSuccess } from '../../libs/toast';
import { createLogger } from '../../libs/logger';
import { DIGITAL_PURCHASES_ENABLED, IS_APP_STORE_BUILD } from '../../config/storefront';
import { getFreeImages } from '../../services/ai.service';
import { ethers } from 'ethers';
import ERC20_ABI from '../../config/abis/erc20.json';
import { buildContract, useWeb3Provider } from '../../hooks/use-web3';
import { writeContractAA } from '../../libs/aa.write';
import { useAuthActions } from '../../context/AuthContext';
import {
  claimCoinTopUp,
  coinAmountFor,
  coinKey,
  fetchTopUpCoins,
  readCoinBalances,
  type TopUpCoin,
} from '../../libs/coinTopUp';
import CoinPayList from './CoinPayList';
import AnyCoinPay from './AnyCoinPay';
import { TopUpAndCreate, packsFor } from './TopUpAndCreate';
import { useAppTokensEnabled } from '../../hooks/useAppTokens';

/** Prices are DHB at the peg: one DHB is $0.001. */
const USD_PER_DHB = 0.001;
import { useTranslation } from 'react-i18next';
import { SHEET_GLASS_FILL } from "../../theme/sheetGlass";
import { SheetGlassFill } from "../ui/SheetGlass";
import SheetBackdrop, { useSheetBackdrop } from "../ui/SheetBackdrop";
import { useOpenedOnce } from "../ui/WhenOpened";

const log = createLogger('CreditPaywallSheet');
const DEHUB_COIN = require('../../assets/web-icons/dehub-coin.png');

export interface PaywallModelOption {
  id: string;
  name: string;
  description: string;
  baseCostUsd: number;
  /** Set to explain why a model cannot be used for this run. */
  unavailableReason?: string;
}

export interface CreditPaywallSheetProps {
  avatarPrompt?: string;
  /** What was asked for and the picture it starts from, shown when Tokens run short. */
  prompt?: string;
  picture?: string;
  visible: boolean;
  title: string;
  icon: IconName;
  subtitle?: string;
  models: PaywallModelOption[];
  selectedModelId: string;
  onSelectModel: (id: string) => void;
  /** What to price. `modelId` is filled in from `selectedModelId`. */
  quoteKind: AiJobKind;
  quoteExtras?: { durationSeconds?: number; quality?: 'none' | 'standard' | 'HD'; quantity?: number; resolution?: string; hasEndFrame?: boolean; hasInlineMedia?: boolean; hasAudioReferences?: boolean; hasVideoReferences?: boolean };
  /** Extra line under the cost breakdown, e.g. a batch note. */
  footnote?: string;
  confirmLabel?: string;
  isBusy?: boolean;
  onClose: () => void;
  /** Receives the hash of the transfer that paid for this run. */
  onConfirm: (txHash: string, avatar?: import('../../libs/creatorAvatar').AvatarSubmission) => void;
  /**
   * Run on a free starter image instead of paying. Only image paywalls pass
   * it; the sheet offers it when the selected model is one the free images
   * cover and some are left.
   */
  onConfirmFree?: () => void;
}

/** What the free-images endpoint answered, as `useFreeImages` holds it. */
interface FreeImagesAnswer {
  remaining: number;
  models: string[];
}

const CreditPaywallSheetComponent: React.FC<CreditPaywallSheetProps & {
  /** Free images already fetched by the caller, so the sheet does not ask again. */
  knownFreeImages?: FreeImagesAnswer;
}> = ({
  knownFreeImages,
  prompt,
  picture,
  visible,
  title,
  icon,
  subtitle: subtitleProp,
  models,
  selectedModelId,
  onSelectModel,
  quoteKind,
  quoteExtras,
  footnote,
  confirmLabel: confirmLabelProp,
  isBusy = false,
  onClose,
  onConfirm,
  onConfirmFree,
}) => {
  const { t: _copy } = _useCopy();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const sheetHeight = screenHeight * 0.82;
  const navigation = useNavigation<any>();
  const { t } = useTranslation();
  // Defaults resolved here rather than in the destructure so they translate.
  const subtitle = subtitleProp ?? t('paywall.subtitle');
  const confirmLabel = confirmLabelProp ?? t('paywall.generate');

  const [modelListOpen, setModelListOpen] = useState(false);
  const [isPaying, setIsPaying] = useState(false);

  const quantity = quoteExtras?.quantity ?? 1;
  const model = useMemo(
    () => models.find((m) => m.id === selectedModelId) || models[0],
    [models, selectedModelId],
  );
  const fetchedFreeImages = useFreeImages(visible && !!onConfirmFree && quoteKind === 'image' && !knownFreeImages);
  const freeImages = knownFreeImages ?? fetchedFreeImages;
  const freeAvailable =
    !!onConfirmFree && quantity === 1 && !!model && freeImages.remaining > 0 && freeImages.models.includes(model.id);

  const quoteRequest: AiQuoteRequest | null = model
      ? {
          kind: quoteKind,
          modelId: model.id,
          durationSeconds: quoteExtras?.durationSeconds,
          resolution: quoteExtras?.resolution,
          hasEndFrame: quoteExtras?.hasEndFrame,
          hasInlineMedia: quoteExtras?.hasInlineMedia,
          hasAudioReferences: quoteExtras?.hasAudioReferences,
          hasVideoReferences: quoteExtras?.hasVideoReferences,
          quality: quoteExtras?.quality,
          quantity,
        }
      : null;
  const requestKey = JSON.stringify(quoteRequest);
  const latestRequest = useRef({ requestKey, visible });
  latestRequest.current = { requestKey, visible };
  // The App Store build only ever opens this for a free image (see the gate
  // below), so it never asks for a price or reads a wallet.
  const { priceDhb, priceUsd, isLoading: isQuoting, error: quoteError } = useJobQuote(quoteRequest, visible && !IS_APP_STORE_BUILD);
  // Gated on `visible`: all three paywall sheets stay mounted in the assistant
  // tree, so ungated these would each read a wallet balance the moment the
  // screen opened.
  const {
    walletDhb,
    creditsUsd,
    inAppDhb,
    bankedDhb,
    isLoading: isWalletLoading,
    unsupportedChain: chainProblem,
    payForJob,
    refresh: refreshBalance,
  } = useJobPayment(visible && !IS_APP_STORE_BUILD);
  // Subscription tokens pay without a transfer, so the connected chain only
  // matters when they fall short.
  const paidByCredits = creditsCoverPrice(creditsUsd, priceDhb);
  const isShort = !isWalletLoading && !paidByCredits && priceDhb > 0 && walletDhb < priceDhb;
  // Short of Tokens is answered by adding them and creating in one go. That
  // needs no chain either.
  const appTokens = useAppTokensEnabled();
  const topUp = visible && isShort && appTokens && DIGITAL_PURCHASES_ENABLED && !freeAvailable && packsFor(priceDhb - inAppDhb).length > 0;
  const [payGap, setPayGap] = useState(false);
  useEffect(() => { if (!topUp) setPayGap(false); }, [topUp]);
  const unsupportedChain = paidByCredits || topUp || Math.max(bankedDhb, inAppDhb) >= priceDhb ? null : chainProblem;

  const costUsd = priceUsd;
  const unitCostUsd = quantity > 0 ? costUsd / quantity : 0;

  // Offering a payment somebody cannot make would only fail at the signature,
  // so a wallet short of the price is sent to buy instead.
  const needsTokens =
    isShort && !unsupportedChain;

  /* ── Not enough DHB: pay the same amount in USDT or USDC ─────────────── */
  const { account, chainId: walletChainId, provider } = useWeb3Provider();
  const { switchChain } = useAuthActions();
  const coinPay = needsTokens && DIGITAL_PURCHASES_ENABLED;
  const [coins, setCoins] = useState<TopUpCoin[]>([]);
  const [coinBalances, setCoinBalances] = useState<Record<string, number | null>>({});
  const [coinPick, setCoinPick] = useState<string | null>(null);
  const [coinStage, setCoinStage] = useState('');
  const [anyCoin, setAnyCoin] = useState(false);
  useEffect(() => { if (!visible) setAnyCoin(false); }, [visible]);
  const coinUsd = Math.max(0.01, (priceDhb - inAppDhb) * USD_PER_DHB);
  useEffect(() => {
    if (!coinPay || !account) return;
    let alive = true;
    fetchTopUpCoins()
      .then(async (list) => {
        if (!alive) return;
        setCoins(list);
        const balances = await readCoinBalances(list, account);
        if (!alive) return;
        setCoinBalances(balances);
        const need = Number(coinAmountFor(coinUsd));
        const best = list.find((c) => (balances[coinKey(c)] ?? 0) >= need) || list[0];
        if (best) setCoinPick((prev) => prev ?? coinKey(best));
      })
      .catch(() => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coinPay, account]);
  const pickedCoin = coins.find((c) => coinKey(c) === coinPick) || null;
  // Switched as soon as a coin is picked: the provider only reflects the new
  // chain after a render, so switching mid-payment would sign on the old one.
  useEffect(() => {
    if (pickedCoin && walletChainId && walletChainId !== pickedCoin.chainId) {
      switchChain(pickedCoin.chainId).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedCoin?.chainId]);

  /* ── Sheet animation ─────────────────────────────────────────────────── */
  const translateY = useSharedValue(sheetHeight);
  const backdropOpacity = useSharedValue(0);
  const backdrop = useSheetBackdrop();
  const [isFullyClosed, setIsFullyClosed] = useSheetClosed(visible);
  const yielded = useYieldToWalletUnlock(!isFullyClosed);

  useEffect(() => {
    if (visible) {
      setIsFullyClosed(false);
      setModelListOpen(false);
      // The wallet balance refetches itself when `visible` enables the hook.
      translateY.value = withTiming(0, { duration: 250, easing: Easing.out(Easing.cubic) });
      backdropOpacity.value = withTiming(1, { duration: 200 });
    } else {
      translateY.value = withTiming(
        sheetHeight,
        { duration: 220, easing: Easing.in(Easing.cubic) },
        () => runOnJS(setIsFullyClosed)(true),
      );
      backdropOpacity.value = withTiming(0, { duration: 180 });
    }
    // Shared values are stable refs, so they do not belong in the dep list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const closeSheet = useCallback(() => {
    if (isPaying) return; // A signature is in flight; closing would orphan it.
    translateY.value = withTiming(
      sheetHeight,
      { duration: 220, easing: Easing.in(Easing.cubic) },
      () => runOnJS(onClose)(),
    );
    backdropOpacity.value = withTiming(0, { duration: 180 });
  }, [isPaying, onClose, translateY, backdropOpacity, sheetHeight]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropOpacity.value }));

  /* ── Confirm ─────────────────────────────────────────────────────────── */

  const handleConfirm = useCallback(async (funded = false) => {
    if (priceDhb <= 0 || !model || !quoteRequest || isQuoting || quoteError) return;

    if (model.unavailableReason) {
      toastError(model.unavailableReason);
      return;
    }
    if (unsupportedChain) {
      toastError(unsupportedChain);
      return;
    }

    if (needsTokens && !funded) {
      if (!coinPay || !pickedCoin) {
        onClose();
        navigation.navigate(ScreenNames.Dpay, { initialTab: "buy" });
        return;
      }
      if (!provider || !account) return;
      if (walletChainId !== pickedCoin.chainId) {
        switchChain(pickedCoin.chainId).catch((e: unknown) => toastError(e));
        return;
      }
      setIsPaying(true);
      try {
        setCoinStage(_copy('coinPay.confirmInWallet', { defaultValue: 'Confirm in your wallet…' }));
        const token = await buildContract(provider, ERC20_ABI, pickedCoin.address, true);
        const tx = await writeContractAA(
          token,
          'transfer',
          [pickedCoin.treasuryAddress, ethers.utils.parseUnits(coinAmountFor(coinUsd), pickedCoin.decimals)],
          { context: 'send' },
        );
        if (!tx?.hash) throw new Error(t('subscriptions.noTxHash'));
        setCoinStage(_copy('coinPay.arriving', { defaultValue: 'Payment on its way…' }));
        await claimCoinTopUp(tx.hash, pickedCoin, account);
      } catch (err) {
        log.error('coin top-up failed:', err);
        const message = err instanceof Error ? err.message : '';
        if (!/reject|denied|cancel/i.test(message)) toastError(message || t('paywall.paymentFailed'));
        setIsPaying(false);
        setCoinStage('');
        return;
      }
      setCoinStage('');
      setIsPaying(false);
    }

    setIsPaying(true);
    try {
      const txHash = await confirmQuotedJob(quoteRequest, priceDhb,
        () => latestRequest.current.visible && latestRequest.current.requestKey === requestKey,
        payForJob, _copy('copy.c54cf53e7876', { defaultValue: 'The price changed. Review the new quote.' }));
      toastSuccess(t('paywall.paymentConfirmed'));
      onConfirm(txHash);
    } catch (err) {
      log.error('payment failed:', err);
      toastError(err instanceof Error ? err.message : t('paywall.paymentFailed'));
      if (funded) refreshBalance();
    } finally {
      setIsPaying(false);
    }
  }, [
    priceDhb,
      requestKey,
      quoteRequest,
      isQuoting,
      quoteError,
    model,
    unsupportedChain,
    needsTokens,
    coinPay,
    pickedCoin,
    provider,
    account,
    walletChainId,
    coinUsd,
    switchChain,
    onConfirm,
    onClose,
    navigation,
    payForJob,
    refreshBalance,
  ]);

  if (isFullyClosed && !visible) return null;

  const confirmDisabled = freeAvailable
    ? isBusy || !model
    : isQuoting || isWalletLoading || isBusy || isPaying || priceDhb <= 0 || !model;

  const buttonLabel = coinStage
    ? coinStage
    : isPaying
    ? t('paywall.paying')
    : isBusy
      ? t('paywall.generating')
      : freeAvailable
        ? t('paywall.generateFree', { count: freeImages.remaining })
      : needsTokens && coinPay && pickedCoin
        ? _copy('coinPay.payWith', { defaultValue: 'Pay with {{symbol}} and create', symbol: pickedCoin.symbol })
      : needsTokens
        ? t('paywall.buyDhb')
        : t('paywall.payAmount', { amount: formatDhb(priceDhb), action: confirmLabel });

  return (
    <Modal
      visible={!isFullyClosed && !yielded}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={closeSheet}
    >
      <GestureHandlerRootView style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
          <SheetBackdrop backdrop={backdrop} />
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={closeSheet} />
        </Animated.View>

        <DraggableSheet
          offset={translateY}
          onPullClose={closeSheet}
          enabled={visible && !isPaying}
          headerHeight={24}
          style={[s.sheet, { maxHeight: sheetHeight, paddingBottom: insets.bottom + 16 }]}>
          <SheetGlassFill backdropBlurred={backdrop.blurred} style={[StyleSheet.absoluteFill, s.overlay]} />

          <Animated.View>
            <View style={s.handleWrap}>
              <View style={s.handle} />
            </View>
          </Animated.View>

          <SheetScrollView style={{ flexGrow: 0 }} showsVerticalScrollIndicator={false} bounces={false}>
            {topUp && !payGap && model ? (
              <TopUpAndCreate
                cost={priceDhb}
                held={inAppDhb}
                icon={icon}
                prompt={prompt}
                picture={picture}
                model={model}
                detail={quoteKind === 'video' && quoteExtras?.durationSeconds
                  ? t('topUp.seconds', { defaultValue: '{{amount}} seconds', amount: quoteExtras.durationSeconds }) : undefined}
                models={models}
                quantity={quantity}
                onSelectModel={onSelectModel}
                onPayGap={() => setPayGap(true)}
                onFunded={() => { void handleConfirm(true); }}
                onClose={closeSheet}
                busy={isPaying || isBusy}
              />
            ) : (<>
            <View style={s.headerRow}>
              <View style={s.headerLeft}>
                {!payGap && <Icon name={icon} size={22} color="#F9FBFF" />}
                <Text style={s.title}>{payGap ? t('topUp.gapTitle', { defaultValue: 'Pay the missing {{amount}}', amount: Math.ceil(priceDhb - inAppDhb).toLocaleString() }) : title}</Text>
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={closeSheet} activeOpacity={0.7} hitSlop={8}>
                <Icon name="X" size={20} color="#6F7174" />
              </TouchableOpacity>
            </View>
            {!IS_APP_STORE_BUILD && <Text style={s.subtitle}>{payGap
              ? t('topUp.gapNote', { defaultValue: 'Pick a coin you hold. It covers what is missing, then your creation starts.' }) : subtitle}</Text>}
            {!payGap && (<>

            {/* Model selector. Fixed in the App Store build, where the run is a
                free image on the model that was chosen before this opened. */}
            <TouchableOpacity
              style={s.selector}
              activeOpacity={0.8}
              disabled={IS_APP_STORE_BUILD}
              onPress={() => setModelListOpen((open) => !open)}
            >
              <View style={s.selectorLeft}>
                <View style={{ flex: 1 }}>
                  <Text style={s.selectorName}>{model?.name}</Text>
                  <Text style={s.selectorDesc}>{model?.description}</Text>
                </View>
              </View>
              {!IS_APP_STORE_BUILD && (
                <Icon name={modelListOpen ? 'ChevronUp' : 'ChevronDown'} size={18} color="#6F7174" />
              )}
            </TouchableOpacity>

            {modelListOpen && (
              <View style={s.modelList}>
                {models.map((option) => {
                  // Per-row figures are indicative. The selected model is
                  // re-quoted by the server before anything is charged.
                  const rowUsd = withMarkup(option.baseCostUsd) * quantity;
                  const rowDhb = indicativeDhb(option.baseCostUsd, quantity);
                  const isSelected = option.id === selectedModelId;
                  return (
                    <TouchableOpacity accessibilityState={{ selected: isSelected }}
                      key={option.id}
                      style={[s.modelRow, isSelected && s.modelRowSelected]}
                      activeOpacity={0.75}
                      onPress={() => {
                        onSelectModel(option.id);
                        setModelListOpen(false);
                      }}
                    >
                      <View style={s.modelRowLeft}>
                        <View style={{ flex: 1 }}>
                          <Text style={s.modelName}>{option.name}</Text>
                          <Text style={s.modelDesc}>
                            {option.unavailableReason || option.description}
                          </Text>
                        </View>
                      </View>
                      <View style={s.modelRowRight}>
                        <Text style={s.modelPrice}>${rowUsd.toFixed(2)}</Text>
                        <Text style={s.modelDhb}>~{formatDhb(rowDhb)} <DhbCoin label={t('tip.tokensUnit')} /></Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* Cost breakdown, quoted price and wallet balance. */}
            {!IS_APP_STORE_BUILD && (<>
            <View style={s.card}>
              <View style={s.line}>
                <Text style={s.lineLabel}>
                  {quantity > 1 ? _copy("copy.6ff9754d0ec3", { defaultValue: "Cost ({{value1}} × ${{value2}})", value1: quantity, value2: unitCostUsd.toFixed(2) }) : _copy("copy.204a5eb2cd28", { defaultValue: "Cost" })}
                </Text>
                <Text style={s.lineValue}>${costUsd.toFixed(2)}</Text>
              </View>
              <View style={s.divider} />
              <View style={s.line}>
                <Text style={[s.lineLabel, { fontWeight: '600' }]}>{t('paywall.total')}</Text>
                <Text style={[s.lineValue, { fontWeight: '700' }]}>${costUsd.toFixed(2)}</Text>
              </View>
            </View>

            {/* Server-quoted price */}
            <View style={s.card}>
              {isQuoting ? (
                <View style={s.quoting}>
                  <ActivityIndicator size="small" color="#F4F4F5" />
                  <Text style={s.quotingText}>{t('paywall.pricing')}</Text>
                </View>
              ) : (
                <>
                  <View style={s.line}>
                    <View style={s.payLeft}>
                      <Image source={DEHUB_COIN} style={s.coin} />
                      <Text style={s.payLabel}>{t('paywall.payWithDhb')}</Text>
                    </View>
                    <Text style={s.payAmount}>{formatDhb(priceDhb)}</Text>
                  </View>
                  {!!quoteError && <Text style={s.warnText}>{quoteError}</Text>}
                </>
              )}
            </View>

            {/* Wallet balance */}
            <View style={s.balanceRow}>
              <Text style={s.lineLabel}>{t('paywall.yourDhb')}</Text>
              <View style={s.balanceRight}>
                <Image source={DEHUB_COIN} style={s.coinSmall} />
                {isWalletLoading ? (
                  <ActivityIndicator size="small" color="#A6A9AC" />
                ) : (
                  <Text style={[s.balanceAmount, needsTokens && { color: '#F4F4F5' }]}>
                    {formatDhb(walletDhb)}
                  </Text>
                )}
              </View>
            </View>
            </>)}

            {!!footnote && <Text style={s.footnote}>{footnote}</Text>}
            {quoteKind === 'image' && quantity > 1 && <Text style={s.footnote}>{t('creator.batchPaymentHelp')}</Text>}

            {freeAvailable && (
              <Text style={s.footnote}>{t('paywall.freeImagesLeft', { count: freeImages.remaining })}</Text>
            )}

            {!!unsupportedChain && !isQuoting && (
              <View style={s.warnBanner}>
                <Text style={s.warnText}>{unsupportedChain}</Text>
              </View>
            )}

            </>)}

            {coinPay && !unsupportedChain && !isQuoting && anyCoin && (
              <AnyCoinPay
                usdNeeded={coinUsd}
                account={account}
                onBack={() => setAnyCoin(false)}
                onFunded={() => { setAnyCoin(false); handleConfirm(true); }}
              />
            )}

            {coinPay && !unsupportedChain && !isQuoting && !anyCoin && (
              <CoinPayList
                coins={coins}
                balances={coinBalances}
                picked={coinPick}
                onPick={setCoinPick}
                usd={coinUsd}
                priceDhb={priceDhb}
                walletDhb={walletDhb}
                disabled={isPaying}
                onAnyCoin={() => setAnyCoin(true)}
                untitled={payGap}
              />
            )}

            {!IS_APP_STORE_BUILD && needsTokens && !coinPay && !unsupportedChain && !isQuoting && (
              <View style={s.warnBanner}>
                <Text style={s.warnText}>{_copy("copy.27c7325ba6f7", { defaultValue: "This costs " })}{formatDhb(priceDhb)} <DhbCoin label={t('tip.tokensUnit')} />{_copy("copy.3d717322f7c9", { defaultValue: " and you hold " })}{formatDhb(walletDhb)}.
                </Text>
              </View>
            )}
            </>)}
          </SheetScrollView>

          {(!topUp || payGap) && <View style={s.footer}>
            <TouchableOpacity
              style={s.cancelBtn}
              onPress={payGap ? () => { setAnyCoin(false); setPayGap(false); } : closeSheet}
              activeOpacity={0.7}
              disabled={isPaying}
            >
              <Text style={s.cancelBtnText}>{payGap ? t('profile.back') : t('common.cancel')}</Text>
            </TouchableOpacity>
            {/* The App Store build sells no run (3.1.1); it opens this only for
                a free image, so until the free count arrives it just waits. */}
            {anyCoin || payGap && !pickedCoin ? null : !DIGITAL_PURCHASES_ENABLED && !freeAvailable ? (
              <View style={[s.confirmBtn, s.confirmBtnDisabled]}>
                <ActivityIndicator size="small" color="#09090B" />
              </View>
            ) : (
            <TouchableOpacity
              style={[s.confirmBtn, confirmDisabled && s.confirmBtnDisabled]}
              onPress={freeAvailable ? onConfirmFree : () => handleConfirm()}
              disabled={confirmDisabled}
              activeOpacity={0.8}
            >
              {isPaying || isBusy ? (
                <ActivityIndicator size="small" color="#09090B" />
              ) : (
                <Text style={s.confirmBtnText}>{buttonLabel}</Text>
              )}
            </TouchableOpacity>
            )}
          </View>}
        </DraggableSheet>
      </GestureHandlerRootView>
    </Modal>
  );
};

const s = StyleSheet.create({
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
  overlay: {
    backgroundColor: SHEET_GLASS_FILL,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  handleWrap: { alignItems: 'center', paddingVertical: 10 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)' },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 4,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: '#F9FBFF', fontSize: 18, fontWeight: '700' },
  subtitle: { color: '#A6A9AC', fontSize: 13, paddingHorizontal: 20, marginBottom: 16 },
  selector: {
    marginHorizontal: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(255,255,255,0.05)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  selectorLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  selectorName: { color: '#F9FBFF', fontSize: 15, fontWeight: '600' },
  selectorDesc: { color: '#A6A9AC', fontSize: 11, marginTop: 2 },
  modelList: {
    marginHorizontal: 16,
    marginTop: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: '#1A1A1D',
    overflow: 'hidden',
  },
  modelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.06)',
    gap: 10,
  },
  modelRowSelected: { backgroundColor: 'rgba(255,255,255,0.08)' },
  modelRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  modelName: { color: '#F9FBFF', fontSize: 14, fontWeight: '500' },
  modelDesc: { color: '#A6A9AC', fontSize: 11, marginTop: 1 },
  modelRowRight: { alignItems: 'flex-end' },
  modelPrice: { color: '#F9FBFF', fontSize: 13, fontWeight: '600' },
  modelDhb: { color: '#A6A9AC', fontSize: 11, marginTop: 1 },
  card: {
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 12,
  },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  lineLabel: { color: '#A6A9AC', fontSize: 13 },
  lineValue: { color: '#F9FBFF', fontSize: 13, fontWeight: '500' },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.08)',
    marginVertical: 6,
  },
  payLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  payLabel: { color: '#F9FBFF', fontSize: 14, fontWeight: '500' },
  payAmount: { color: '#F9FBFF', fontSize: 17, fontWeight: '700' },
  coin: { width: 22, height: 22 },
  coinSmall: { width: 18, height: 18 },
  quoting: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 6 },
  quotingText: { color: '#A6A9AC', fontSize: 13 },
  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  balanceRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  balanceAmount: { color: '#F9FBFF', fontSize: 14, fontWeight: '600' },
  footnote: {
    color: '#A6A9AC',
    fontSize: 11,
    textAlign: 'center',
    marginHorizontal: 24,
    marginTop: 10,
    lineHeight: 16,
  },
  warnBanner: {
    marginHorizontal: 16,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
  },
  warnText: { color: '#F4F4F5', fontSize: 13, textAlign: 'center' },
  footer: { flexDirection: 'row', gap: 12, marginTop: 16, paddingHorizontal: 16 },
  cancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  cancelBtnText: { color: '#F9FBFF', fontSize: 15, fontWeight: '600' },
  confirmBtn: {
    flex: 1.4,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F4F4F5',
    paddingHorizontal: 8,
  },
  confirmBtnDisabled: { opacity: 0.4 },
  confirmBtnText: { color: '#09090B', fontSize: 15, fontWeight: '700', textAlign: 'center' },
});

/**
 * The App Store build sells no generation (3.1.1), so a paid run never opens
 * a sheet: it gets a short notice instead. Only a free starter image goes
 * through, and the sheet opens once the server confirms one is left for the
 * chosen model.
 */
function AppStorePaywallGate(props: CreditPaywallSheetProps) {
  const { t } = useTranslation();
  const { visible, onClose, onConfirmFree, quoteKind, quoteExtras, models, selectedModelId } = props;
  const [freeReady, setFreeReady] = useState(false);
  // The answer that opened the sheet is handed to it, so it does not fetch the
  // same count again and sit on a spinner for a second round trip. Kept after
  // closing so the sheet reads the same while it slides away.
  const [freeImages, setFreeImages] = useState<FreeImagesAnswer>();
  const modelId = (models.find((m) => m.id === selectedModelId) || models[0])?.id;
  const mayBeFree = !!onConfirmFree && quoteKind === 'image' && (quoteExtras?.quantity ?? 1) === 1;
  useEffect(() => {
    setFreeReady(false);
    if (!visible) return;
    let live = true;
    const refuse = () => {
      if (!live) return;
      toastInfo(t('storefront.unavailable'));
      onClose();
    };
    if (!mayBeFree || !modelId) {
      refuse();
      return;
    }
    getFreeImages()
      .then((res) => {
        if (!live) return;
        if ((res.remaining ?? 0) > 0 && (res.models ?? []).includes(modelId)) {
          setFreeImages({ remaining: res.remaining ?? 0, models: res.models ?? [] });
          setFreeReady(true);
        } else refuse();
      })
      .catch(refuse);
    return () => { live = false; };
    // Decided once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  return <CreditPaywallSheetComponent {...props} visible={visible && freeReady} knownFreeImages={freeImages} />;
}

const CreditPaywallSheet = (props: CreditPaywallSheetProps) => {
  // Four of these sit closed on the assistant screen, which renders on every
  // keystroke and every streamed token. Nothing is built until the first open;
  // after that the sheet stays mounted, as WhenOpened does.
  if (!useOpenedOnce(props.visible)) return null;
  return IS_APP_STORE_BUILD ? <AppStorePaywallGate {...props} /> :
    props.quoteKind === 'video' && props.selectedModelId === 'kling-avatar-v2' ? <AvatarCreditPaywallSheet {...props} /> : <CreditPaywallSheetComponent {...props} />;
};
export default memo(CreditPaywallSheet);
