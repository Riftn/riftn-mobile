import { TokenText, TokenWord } from "../common/TokenAmount";
import { PaymentBalance } from '../common/PaymentBalance';
import { validateMonetization } from '../../libs/monetization';
import { ppvTokenLabel, tokenSlot } from '../../libs/token-label';
import { useTranslation as _useCopy } from 'react-i18next';
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
/**
 * MonetizationPanel
 *
 * Slide-up panel for PPV, Bounty, and Token Gated settings —
 * the same switches web shows in PostAccessToggles, in the same order.
 * Each option that needs values has a toggle + expandable inline form:
 * toggling on opens the form; confirming closes it and keeps the toggle on.
 */
import { useTranslation } from "react-i18next";
import React, { useCallback, useEffect, useState } from "react";
import { View, Text, TextInput, TouchableOpacity } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import Icon from "../ui/Icon";
import GlassIndicator from "../ui/GlassIndicator";
import CustomSwitch from "../ui/CustomSwitch";
import { isSolanaChain, SOLANA_SPL_TOKENS } from "../../config/solana.constants";
import { DIRECT_TIP_TOKENS } from "../../libs/direct-tip-tokens";
import { supportedTokens, ChainId } from "../../config/constants";
import { useCreatorPlans } from "../../hooks/useCreatorPlans";
import { useUser } from "../../context/AuthContext";
import { parsePpvPreviewSeconds } from "../../libs/ppv-preview";
import { FIELD_TEXT } from "../../theme/inputs";
import { useAppTokens, useAppTokensEnabled } from "../../hooks/useAppTokens";
import { getNFT } from "../../services/nft.service";
import { nftGateCollection, nftGateCopies, nftGateLabel, parseNftGateInput } from "../../libs/nft-gate";


export type PpvData = {
  price: string;
  previewSeconds?: string;
  /** Payment token symbol — DHB on EVM, or an SPL token on Solana (#41). */
  tokenSymbol?: string;
};

export type BountyData = {
  viewers: string;
  commenters: string;
  /** First likes / new followers to pay. Token-balance bounties only. */
  likes?: string;
  follows?: string;
  rewardPerPerson: string;
};

export type TokenGateData = {
  minAmount: string;
  /** Gate token symbol — DHB on EVM, or an SPL token on Solana (#41). */
  tokenSymbol?: string;
  /** Gate token contract address (EVM, #43) — any token on Base / BNB / ETH. */
  contractAddress?: string;
  /** Set = holders of this Riftn NFT only (contractAddress = its collection). */
  nftTokenId?: string;
  nftChainId?: number;
};

export type MonetizationState = {
  ppvEnabled: boolean;
  ppvData: PpvData;
  bountyEnabled: boolean;
  bountyData: BountyData;
  tokenGatedEnabled: boolean;
  tokenGateData: TokenGateData;
  /**
   * Gate the post behind the creator’s own subscription plans. Sent as plan
   * ids in `plans`, never as a token lock — see useUploadPost.
   */
  subscribersEnabled: boolean;
};

type MonetizationPanelProps = {
  draftScope?: string;
  canConfigurePpvPreview?: boolean;
  state: MonetizationState;
  onChange: (next: MonetizationState) => void;
  /** Open plan setup above the composer without abandoning the post draft. */
  onCreatePlan?: () => void;
  /** Which section to auto-expand when the panel mounts, if any. */
  autoExpandSection?: "ppv" | "bounty" | "tokenGated" | null;
  onAutoExpandHandled?: () => void;
  /** Active post mint chain — enables SPL token selection on Solana (#41). */
  postChainId?: number;
};

/** Inline SPL token chip selector (Solana monetization). */
const SplTokenSelector: React.FC<{
  value?: string;
  onSelect: (symbol: string) => void;
}> = ({ value, onSelect }) => (
  <View className="flex-row gap-2 mb-3">
    {SOLANA_SPL_TOKENS.map((t) => {
      const active = (value || "SOL") === t.symbol;
      return (
        <TouchableOpacity accessibilityState={{ selected: active }}
          key={t.symbol}
          onPress={() => onSelect(t.symbol)}
          className={`px-3 py-1.5 rounded-lg border ${
            active
              ? "bg-white/15 border-white/30"
              : "bg-theme-neutrals-900 border-theme-neutrals-700"
          }`}
        >
          <Text className={active ? "text-white text-xs font-semibold" : "text-theme-neutrals-400 text-xs"}>
            {ppvTokenLabel(t.symbol)}
          </Text>
        </TouchableOpacity>
      );
    })}
  </View>
);

const EVM_CHAIN_LABELS: Record<number, string> = {
  [ChainId.BASE_MAINNET]: "Base",
  [ChainId.BSC_MAINNET]: "BNB",
  [ChainId.MAINNET]: "Ethereum",
};

/** Validate an EVM ERC-20 contract address (#43 custom token gating). */
const isValidEvmAddress = (addr: string): boolean => /^0x[0-9a-fA-F]{40}$/.test(addr.trim());


const SECTION_HEIGHT_PPV = 160;
const SECTION_HEIGHT_BOUNTY = 520;
const SECTION_HEIGHT_TOKEN = 160;

type ExpandableSectionProps = {
  expanded: boolean;
  maxHeight: number;
  children: React.ReactNode;
};

const ExpandableSection: React.FC<ExpandableSectionProps> = ({
  expanded,
  maxHeight,
  children,
}) => {
  const height = useSharedValue(expanded ? maxHeight : 0);
  const opacity = useSharedValue(expanded ? 1 : 0);

  useEffect(() => {
    height.value = withTiming(expanded ? maxHeight : 0, { duration: 220 });
    opacity.value = withTiming(expanded ? 1 : 0, { duration: 220 });
  }, [expanded, maxHeight, height, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    height: height.value,
    opacity: opacity.value,
    overflow: "hidden" as const,
  }));

  return <Animated.View style={animStyle}>{children}</Animated.View>;
};


const MonetizationPanel: React.FC<MonetizationPanelProps> = ({
  draftScope = "post:new",
  state,
  onChange,
  autoExpandSection,
  onAutoExpandHandled,
  postChainId,
  onCreatePlan,
  canConfigurePpvPreview = false,
}) => {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const isSolana = isSolanaChain(postChainId);
  // The gate is the creator's own plans, so with none there is nothing to gate
  // on and the row stays off — see the comment on the switch.
  const user = useUser() as any;
  const { hasPlans, hasAnyPlan, isLoading: plansLoading } = useCreatorPlans(user?.address);
  const evmGateChainId = postChainId && !isSolana ? postChainId : ChainId.BASE_MAINNET;
  const evmLockTokens = React.useMemo(
    () => supportedTokens.filter((t) => t.chainId === evmGateChainId),
    [evmGateChainId],
  );
  const evmChainLabel = EVM_CHAIN_LABELS[evmGateChainId] || "Base";
  // EVM posts can be priced in DHB or, where the chain's controller takes
  // them, USDC/USDT (paid straight to the creator, no swap).
  // With app tokens on, pay-per-view is priced and paid in RIFT from the
  // in-app balance only (DHB is RIFT one for one, so the stored symbol stays DHB).
  const riftOnlyPpv = useAppTokensEnabled() && !isSolana;
  // With app tokens on, a bounty is held from the in-app RIFT balance.
  const appBounty = riftOnlyPpv;
  const { data: appTokens } = useAppTokens(appBounty);
  const evmPpvSymbols = React.useMemo(
    () => riftOnlyPpv
      ? ["DHB"]
      : ["DHB", ...DIRECT_TIP_TOKENS.filter((tk) => tk.chainId === evmGateChainId).map((tk) => tk.symbol)],
    [evmGateChainId, riftOnlyPpv],
  );
  // Custom (off-list) token-gating on EVM chains (#43)
  const [gateUseCustom, setGateUseCustom] = useState(false);
  // Holders of one NFT instead of a coin balance.
  const [gateUseNft, setGateUseNft] = useState(false);
  const [nftInput, setNftInput] = useState("");
  const nftId = gateUseNft ? parseNftGateInput(nftInput) : null;
  const [nftPicked, setNftPicked] = useState<
    { id: string; name: string; minted: boolean; chainId?: number; contract: string | null } | null | "loading" | "missing"
  >(null);
  useEffect(() => {
    if (!nftId) { setNftPicked(null); return; }
    let live = true;
    setNftPicked("loading");
    const timer = setTimeout(() => {
      getNFT(nftId, { allowAnonymous: true })
        .then(({ result }: any) => {
          if (!live) return;
          if (!result || String(result.tokenId) !== nftId) { setNftPicked("missing"); return; }
          const chainId = Number(result.chainId) || undefined;
          setNftPicked({
            id: nftId,
            name: String(result.title || result.name || nftGateLabel(nftId)).trim(),
            minted: result.status === "minted",
            chainId,
            contract: chainId ? nftGateCollection(chainId, result.contractAddress) : null,
          });
        })
        .catch(() => { if (live) setNftPicked("missing"); });
    }, 350);
    return () => { live = false; clearTimeout(timer); };
  }, [nftId]);
  const [expandedSection, setExpandedSection] = useState<
    "ppv" | "bounty" | "tokenGated" | null
  >(null);

  // Draft state for forms (not committed until confirm)
  const [ppvDraft, setPpvDraft] = useSurfaceDraft<PpvData>("components/Upload/MonetizationPanel.tsx:ppvDraft", state.ppvData, draftScope);
  const [previewFocused, setPreviewFocused] = useState(false);
  const previewInvalid = canConfigurePpvPreview && parsePpvPreviewSeconds(ppvDraft.previewSeconds) === null;
  const ppvStable = !isSolana && !riftOnlyPpv && (ppvDraft.tokenSymbol === "USDC" || ppvDraft.tokenSymbol === "USDT")
    ? ppvDraft.tokenSymbol
    : null;
  const ppvCurrency = isSolana
    ? (ppvDraft.tokenSymbol || "SOL")
    : ppvStable || ppvTokenLabel("DHB");
  const [bountyDraft, setBountyDraft] = useSurfaceDraft<BountyData>("components/Upload/MonetizationPanel.tsx:bountyDraft", state.bountyData, draftScope);
  const [tokenGateDraft, setTokenGateDraft] = useSurfaceDraft<TokenGateData>("components/Upload/MonetizationPanel.tsx:tokenGateDraft",
    state.tokenGateData, draftScope);

  const gateCurrency = gateUseCustom && !isSolana
    ? tokenGateDraft.tokenSymbol?.trim() || "TOKEN"
    : ppvTokenLabel(tokenGateDraft.tokenSymbol || (isSolana ? "SOL" : "DHB"));

  // Handle auto-expand from bottom bar icon tap
  useEffect(() => {
    if (autoExpandSection) {
      setExpandedSection(autoExpandSection);
      // Load current data into draft
      if (autoExpandSection === "ppv") setPpvDraft.initialize(state.ppvData);
      if (autoExpandSection === "bounty") setBountyDraft.initialize(state.bountyData);
      if (autoExpandSection === "tokenGated") {
        setTokenGateDraft.initialize(state.tokenGateData);
        const addr = state.tokenGateData.contractAddress;
        setGateUseCustom(
          !state.tokenGateData.nftTokenId &&
          !!addr && !evmLockTokens.some((t) => t.address.toLowerCase() === addr.toLowerCase()),
        );
        setGateUseNft(!!state.tokenGateData.nftTokenId);
        setNftInput(state.tokenGateData.nftTokenId ?? "");
        setGateError(null);
      }
      onAutoExpandHandled?.();
    }
  }, [autoExpandSection, onAutoExpandHandled, state, evmLockTokens, setBountyDraft, setPpvDraft, setTokenGateDraft]);


  const handlePpvToggle = useCallback(
    (val: boolean) => {
      if (val) {
        setPpvDraft.initialize(state.ppvData);
        setExpandedSection("ppv");
      } else {
        onChange({ ...state, ppvEnabled: false });
        if (expandedSection === "ppv") setExpandedSection(null);
      }
    },
    [state, onChange, expandedSection, setPpvDraft],
  );

  const confirmPpv = useCallback(() => {
    if (previewInvalid) return;
    // A stablecoin price left in an old draft is RIFT once only RIFT is offered.
    const ppvData = riftOnlyPpv && ppvDraft.tokenSymbol ? { ...ppvDraft, tokenSymbol: undefined } : ppvDraft;
    onChange({ ...state, ppvEnabled: true, ppvData });
    setExpandedSection(null);
  }, [state, onChange, ppvDraft, previewInvalid, riftOnlyPpv]);

  const cancelPpv = useCallback(() => {
    if (!state.ppvEnabled) onChange({ ...state, ppvEnabled: false });
    setExpandedSection(null);
  }, [state, onChange]);


  const handleBountyToggle = useCallback(
    (val: boolean) => {
      if (val) {
        setBountyDraft.initialize(state.bountyData);
        setExpandedSection("bounty");
      } else {
        onChange({ ...state, bountyEnabled: false });
        if (expandedSection === "bounty") setExpandedSection(null);
      }
    },
    [state, onChange, expandedSection, setBountyDraft],
  );

  // Likes and follows only pay from the token balance (the on-chain bounty has no slot for them).
  const bountyPeople = Number(bountyDraft.viewers || 0) + Number(bountyDraft.commenters || 0)
    + (appBounty ? Number(bountyDraft.likes || 0) + Number(bountyDraft.follows || 0) : 0);
  const bountyPool = bountyPeople * Number(bountyDraft.rewardPerPerson);
  const bountyValid = Number.isFinite(bountyPool) && bountyPool > 0 && !validateMonetization({
    ...state, ppvEnabled: false, tokenGatedEnabled: false, bountyEnabled: true, bountyData: bountyDraft,
  }, postChainId);
  const bountyShort = appBounty && bountyValid && !!appTokens && Number(bountyPool.toPrecision(15)) > Number(appTokens.balance);
  const confirmBounty = useCallback(() => {
    const bountyData = appBounty ? bountyDraft : { ...bountyDraft, likes: "", follows: "" };
    onChange({ ...state, bountyEnabled: true, bountyData });
    setExpandedSection(null);
  }, [state, onChange, bountyDraft, appBounty]);

  const cancelBounty = useCallback(() => {
    if (!state.bountyEnabled) onChange({ ...state, bountyEnabled: false });
    setExpandedSection(null);
  }, [state, onChange]);


  const [gateError, setGateError] = useState<string | null>(null);

  const handleTokenGateToggle = useCallback(
    (val: boolean) => {
      if (val) {
        setTokenGateDraft.initialize(state.tokenGateData);
        setGateError(null);
        // Re-open in custom mode if the saved gate token isn't one of the listed tokens.
        const addr = state.tokenGateData.contractAddress;
        setGateUseCustom(
          !state.tokenGateData.nftTokenId &&
          !!addr && !evmLockTokens.some((t) => t.address.toLowerCase() === addr.toLowerCase()),
        );
        setGateUseNft(!!state.tokenGateData.nftTokenId);
        setNftInput(state.tokenGateData.nftTokenId ?? "");
        setExpandedSection("tokenGated");
      } else {
        onChange({ ...state, tokenGatedEnabled: false });
        if (expandedSection === "tokenGated") setExpandedSection(null);
      }
    },
    [state, onChange, expandedSection, evmLockTokens, setTokenGateDraft],
  );

  const confirmTokenGate = useCallback(() => {
    if (gateUseNft) {
      const picked = typeof nftPicked === "object" ? nftPicked : null;
      if (!nftId) { setGateError(t("copy.923ae97019ab", { defaultValue: "Paste a post link or post number" })); return; }
      if (!picked) { setGateError(t("copy.85a0861a7075", { defaultValue: "We couldn't find that post" })); return; }
      if (!picked.minted || !picked.chainId || !picked.contract) {
        setGateError(t("copy.75f65d2210fe", { defaultValue: "That post isn't minted as an NFT yet" }));
        return;
      }
      setGateError(null);
      onChange({
        ...state,
        tokenGatedEnabled: true,
        tokenGateData: {
          minAmount: String(nftGateCopies(tokenGateDraft.minAmount)),
          tokenSymbol: nftGateLabel(picked.id),
          contractAddress: picked.contract,
          nftTokenId: picked.id,
          nftChainId: picked.chainId,
        },
      });
      setExpandedSection(null);
      return;
    }
    let next = { ...tokenGateDraft, nftTokenId: undefined, nftChainId: undefined };
    if (!isSolana) {
      if (gateUseCustom) {
        const addr = (next.contractAddress || "").trim();
        if (!isValidEvmAddress(addr)) {
          setGateError(t("monetization.invalidToken"));
          return;
        }
        next = { ...next, contractAddress: addr, tokenSymbol: (next.tokenSymbol || "TOKEN").trim() || "TOKEN" };
      } else {
        // Resolve the listed token (default DHB) to its on-chain address (#43)
        const sym = next.tokenSymbol || "DHB";
        const picked = evmLockTokens.find((t) => t.symbol === sym) || evmLockTokens.find((t) => t.symbol === "DHB");
        next = { ...next, tokenSymbol: picked?.symbol || "DHB", contractAddress: picked?.address };
      }
    }
    setGateError(null);
    onChange({
      ...state,
      tokenGatedEnabled: true,
      tokenGateData: next,
    });
    setExpandedSection(null);
  }, [state, onChange, tokenGateDraft, isSolana, gateUseCustom, evmLockTokens, gateUseNft, nftPicked, nftId, t]);

  const handleSubscribersToggle = useCallback(
    (val: boolean) => {
      onChange({ ...state, subscribersEnabled: val });
    },
    [state, onChange],
  );

  const cancelTokenGate = useCallback(() => {
    if (!state.tokenGatedEnabled)
      onChange({ ...state, tokenGatedEnabled: false });
    setExpandedSection(null);
  }, [state, onChange]);


  return (
    // No divider or top margin: these rows are the tail of the composer's single
    // options list (Mint, Title, Category, Community, then these), the way web's
    // PostAccessToggles renders them. UploadScreen is the only render site.
    <View>
      {/* Subscribers — EVM only.
          Not token gating: this sends the creator's plan ids on the post, and
          the feed opens it for whoever holds an active subscription to one.
          Token Gated below asks a different question (own N of a token), which
          any stranger can satisfy.

          Off with no plans, deliberately. The switch used to write a DHB lock
          with no amount when there was nothing real to write, which shipped
          posts gated against nothing. No plans, no gate. */}
      {!isSolana && (
        <View className="py-3">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center">
              <Icon name="Star" size={18} color={hasPlans ? "#fff" : "rgba(255,255,255,0.4)"} />
              <Text className={hasPlans ? "text-white text-sm ml-3" : "text-white/40 text-sm ml-3"}>
                {t("leaderboard.subscribers")}
              </Text>
            </View>
            <CustomSwitch
              value={state.subscribersEnabled && hasPlans}
              onValueChange={handleSubscribersToggle}
              disabled={!hasPlans}
            />
          </View>
          {/* Two different reasons the switch can be dead, and they need
              different instructions: no plan at all, or a plan still sitting as
              a draft. Telling someone who already has two to create one is how
              a post ended up gated behind plans nobody could buy. */}
          {!hasPlans && !plansLoading && (
            hasAnyPlan ? (
              <Text className="text-theme-neutrals-500 text-xs mt-1.5">
                {t("monetization.publishPlanFirst")}
              </Text>
            ) : (
              <TouchableOpacity
                onPress={onCreatePlan}
                disabled={!onCreatePlan}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={t("monetization.createPlanAction")}
              >
                <Text className="text-theme-neutrals-400 text-xs mt-1.5 underline">
                  {t("monetization.createPlanFirst")}
                </Text>
              </TouchableOpacity>
            )
          )}
          {state.subscribersEnabled && hasPlans && (
            <Text className="text-theme-neutrals-500 text-xs mt-1.5">
              {t("monetization.subscribersOnly")}
            </Text>
          )}
        </View>
      )}

      <View className="flex-row items-center justify-between py-3">
        <View className="flex-row items-center">
          <Icon name="CreditCard" size={20} color="#fff" />
          <Text className="text-white text-sm ml-3">{_copy("copy.bd9e3879bc60", { defaultValue: "PPV" })}</Text>
        </View>
        <CustomSwitch
          value={state.ppvEnabled || expandedSection === "ppv"}
          onValueChange={handlePpvToggle}
        />
      </View>
      <ExpandableSection
        expanded={expandedSection === "ppv"}
        maxHeight={SECTION_HEIGHT_PPV + (isSolana ? 48 : evmPpvSymbols.length > 1 ? 56 : 0) + (canConfigurePpvPreview ? 116 : 0)}
      >
        <View className="pb-3">
          <Text className="text-white font-semibold text-sm mb-3">
            {t("drawers.setPpvPrice")}
          </Text>
          {isSolana && (
            <SplTokenSelector
              value={ppvDraft.tokenSymbol}
              onSelect={(symbol) => setPpvDraft((d) => ({ ...d, tokenSymbol: symbol }))}
            />
          )}
          {!isSolana && evmPpvSymbols.length > 1 && (
            <View className="flex-row gap-2 mb-3">
              {evmPpvSymbols.map((sym) => {
                const active = (ppvDraft.tokenSymbol || "DHB") === sym;
                return (
                  <TouchableOpacity accessibilityState={{ selected: active }}
                    key={sym}
                    onPress={() => setPpvDraft((d) => ({ ...d, tokenSymbol: sym === "DHB" ? undefined : sym }))}
                    className={`px-3 py-1.5 rounded-lg border ${
                      active ? "bg-white/15 border-white/30" : "bg-theme-neutrals-900 border-theme-neutrals-700"
                    }`}
                  >
                    <Text className={active ? "text-white text-xs font-semibold" : "text-theme-neutrals-400 text-xs"}>
                      {ppvTokenLabel(sym)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
          <Text className="text-theme-neutrals-400 text-xs mb-1.5">
            {t("monetization.price", { currency: ppvCurrency })}
          </Text>
          <TextInput
            value={ppvDraft.price}
            onChangeText={(value) => setPpvDraft((d) => ({ ...d, price: value }))}
            placeholder="10"
            placeholderTextColor="#6F7174"
            keyboardType="decimal-pad"
            className="h-11 px-3 rounded-xl bg-theme-neutrals-900 border border-theme-neutrals-700 text-white text-sm"
          />
          {!riftOnlyPpv && (
          <Text className="text-theme-neutrals-500 text-xs mt-1.5">
            {isSolana
              ? t("monetization.paymentsSolana", { currency: ppvCurrency })
              : ppvStable
                ? t("monetization.paymentsStable", { symbol: ppvStable })
                : t("monetization.paymentsBase")}
          </Text>
          )}
          {canConfigurePpvPreview && (
            <View className="mt-3 gap-1.5">
              <Text className="text-theme-neutrals-100 text-sm">
                {t('ppvPreview.seconds', { defaultValue: 'Free preview (seconds)' })}
              </Text>
              <TextInput
                value={ppvDraft.previewSeconds ?? ''}
                onChangeText={value => setPpvDraft(draft => ({ ...draft, previewSeconds: value }))}
                keyboardType="number-pad"
                onFocus={() => setPreviewFocused(true)}
                onBlur={() => setPreviewFocused(false)}
                accessibilityLabel={t('ppvPreview.seconds', { defaultValue: 'Free preview (seconds)' })}
                accessibilityHint={t('ppvPreview.secondsHint', { defaultValue: 'Choose 1–30 seconds. Enter 0 to skip the preview.' })}
                placeholder="0"
                placeholderTextColor="#6F7174"
                className={`h-11 rounded-xl border bg-theme-neutrals-900 px-3 text-sm text-theme-neutrals-100 ${previewFocused ? "border-theme-neutrals-300" : "border-theme-neutrals-700"}`}
                style={FIELD_TEXT}
              />
              <Text className="text-theme-neutrals-300 text-sm leading-5">
                {t('ppvPreview.secondsHint', { defaultValue: 'Choose 1–30 seconds. Enter 0 to skip the preview.' })}
              </Text>
            </View>
          )}
          <View className="flex-row justify-end mt-3 gap-3">
            <TouchableOpacity onPress={cancelPpv} className="px-4 py-2">
              <Text className="text-theme-neutrals-400 text-sm">{t("common.cancel")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={confirmPpv}
              disabled={previewInvalid}
              accessibilityState={{ disabled: previewInvalid }}
              className={`flex-row items-center px-4 py-2 rounded-xl overflow-hidden ${previewInvalid ? "opacity-50" : ""}`}
            >
              <GlassIndicator borderRadius={12} />
              <Icon name="Check" size={16} color="#fff" />
              <Text className="text-white text-sm ml-1">{t("common.confirm")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ExpandableSection>

      {/* Bounty is EVM-only, as on web — the reward is locked in DHB by the
          mint transaction, and there is no Solana path for it. */}
      {!isSolana && (
        <View className="flex-row items-center justify-between py-3">
          <View className="flex-row items-center">
            <Icon name="Gift" size={18} color="#fff" />
            <Text className="text-white text-sm ml-3">{t("filters.bounty")}</Text>
          </View>
          <CustomSwitch
            value={state.bountyEnabled || expandedSection === "bounty"}
            onValueChange={handleBountyToggle}
          />
        </View>
      )}
      <ExpandableSection
        expanded={!isSolana && expandedSection === "bounty"}
        maxHeight={SECTION_HEIGHT_BOUNTY}
      >
        <View className="pb-3">
          <Text className="text-white font-semibold text-sm mb-2">
            {t("drawers.setupBounty")}
          </Text>
          <View className="flex-row gap-3 mb-2">
            <View className="flex-1">
              <Text className="text-theme-neutrals-400 text-xs mb-1">
                {t("drawers.viewersToReward")}
              </Text>
              <TextInput
                value={bountyDraft.viewers}
                onChangeText={(value) =>
                  setBountyDraft((d) => ({ ...d, viewers: value }))
                }
                placeholder="0"
                placeholderTextColor="#6F7174"
                keyboardType="number-pad"
                className="h-10 px-3 rounded-xl bg-theme-neutrals-900 border border-theme-neutrals-700 text-white text-sm"
                style={FIELD_TEXT}
              />
            </View>
            <View className="flex-1">
              <Text className="text-theme-neutrals-400 text-xs mb-1">
                {t("drawers.commentersToReward")}
              </Text>
              <TextInput
                value={bountyDraft.commenters}
                onChangeText={(value) =>
                  setBountyDraft((d) => ({ ...d, commenters: value }))
                }
                placeholder="0"
                placeholderTextColor="#6F7174"
                keyboardType="number-pad"
                className="h-10 px-3 rounded-xl bg-theme-neutrals-900 border border-theme-neutrals-700 text-white text-sm"
                style={FIELD_TEXT}
              />
            </View>
          </View>
          {appBounty && (
            <View className="flex-row gap-3 mb-2">
              <View className="flex-1">
                <Text className="text-theme-neutrals-400 text-xs mb-1">
                  {t("appTokens.bountyLikesToReward")}
                </Text>
                <TextInput
                  value={bountyDraft.likes ?? ""}
                  onChangeText={(value) =>
                    setBountyDraft((d) => ({ ...d, likes: value }))
                  }
                  placeholder="0"
                  placeholderTextColor="#6F7174"
                  keyboardType="number-pad"
                  accessibilityLabel={t("appTokens.bountyNumberOfLikes")}
                  className="h-10 px-3 rounded-xl bg-theme-neutrals-900 border border-theme-neutrals-700 text-white text-sm"
                  style={FIELD_TEXT}
                />
              </View>
              <View className="flex-1">
                <Text className="text-theme-neutrals-400 text-xs mb-1">
                  {t("appTokens.bountyFollowsToReward")}
                </Text>
                <TextInput
                  value={bountyDraft.follows ?? ""}
                  onChangeText={(value) =>
                    setBountyDraft((d) => ({ ...d, follows: value }))
                  }
                  placeholder="0"
                  placeholderTextColor="#6F7174"
                  keyboardType="number-pad"
                  accessibilityLabel={t("appTokens.bountyNumberOfFollows")}
                  className="h-10 px-3 rounded-xl bg-theme-neutrals-900 border border-theme-neutrals-700 text-white text-sm"
                  style={FIELD_TEXT}
                />
              </View>
            </View>
          )}
          <Text className="text-theme-neutrals-400 text-xs mb-1">
            {t("drawers.rewardPerPerson")}
          </Text>
          <TextInput
            value={bountyDraft.rewardPerPerson}
            onChangeText={(value) =>
              setBountyDraft((d) => ({ ...d, rewardPerPerson: value }))
            }
            placeholder={t("drawers.amountPerPerson")}
            placeholderTextColor="#6F7174"
            keyboardType="decimal-pad"
            className="h-10 px-3 rounded-xl bg-theme-neutrals-900 border border-theme-neutrals-700 text-white text-sm"
            style={FIELD_TEXT}
          />
          {!isSolana && expandedSection === "bounty" && (appBounty ? (
            <View className="my-2 gap-1">
              <Text className="text-white text-xs">{t("appTokens.bountyFromBalance")}</Text>
              {appTokens && (
                <Text className="text-white text-xs"><TokenText size={12} text={t("nearBuy.balanceAmount", { amount: Number(appTokens.balance).toLocaleString(undefined, { maximumFractionDigits: 6 }), symbol: tokenSlot("DHB") })} /></Text>
              )}
              {bountyShort && (
                <Text className="text-white text-xs">{t("appTokens.errorInsufficient")}</Text>
              )}
              <Text className="text-theme-neutrals-400 text-xs">{t("appTokens.bountyAutoPay")}</Text>
              {(Number(bountyDraft.likes) > 0 || Number(bountyDraft.follows) > 0) && (
                <Text className="text-theme-neutrals-400 text-xs">{t("appTokens.bountyHoldNote")}</Text>
              )}
            </View>
          ) : (
            <PaymentBalance wallet={user?.walletAddress || user?.address || ""} chainId={evmGateChainId} network={evmChainLabel} />
          ))}
          {bountyValid && (
            <Text className="text-white text-xs">{t("drawers.totalBountyPool")} · {bountyPool.toLocaleString(undefined, { maximumSignificantDigits: 15 })} <TokenWord symbol={"DHB"} count={bountyPool} /></Text>
          )}
          <View className="flex-row justify-end mt-2 gap-3">
            <TouchableOpacity onPress={cancelBounty} className="px-4 py-2">
              <Text className="text-theme-neutrals-400 text-sm">{t("common.cancel")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={!bountyValid}
              style={{ opacity: bountyValid ? 1 : 0.5 }}
              onPress={confirmBounty}
              className="flex-row items-center px-4 py-2 rounded-xl overflow-hidden"
            >
              <GlassIndicator borderRadius={12} />
              <Icon name="Check" size={16} color="#fff" />
              <Text className="text-white text-sm ml-1">{t("common.confirm")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ExpandableSection>

      <View className="flex-row items-center justify-between py-3">
        <View className="flex-row items-center">
          <Icon name="ShieldCheck" size={18} color="#fff" />
          <Text className="text-white text-sm ml-3">{t("monetization.tokenGated")}</Text>
        </View>
        <CustomSwitch
          value={state.tokenGatedEnabled || expandedSection === "tokenGated"}
          onValueChange={handleTokenGateToggle}
        />
      </View>
      <ExpandableSection
        expanded={expandedSection === "tokenGated"}
        maxHeight={
          SECTION_HEIGHT_TOKEN + (isSolana ? 48 : 56) + (!isSolana && gateUseCustom ? 104 : 0) + (!isSolana && gateUseNft ? 130 : 0)
        }
      >
        <View className="pb-3">
          <Text className="text-white font-semibold text-sm mb-2">
            {t("drawers.tokenGateSettings")}
          </Text>
          {isSolana ? (
            <>
              <Text className="text-theme-neutrals-400 text-xs mb-3">
                {t("monetization.requiresSpl")}
              </Text>
              <SplTokenSelector
                value={tokenGateDraft.tokenSymbol}
                onSelect={(symbol) => setTokenGateDraft((d) => ({ ...d, tokenSymbol: symbol }))}
              />
            </>
          ) : (
            <>
              <Text className="text-theme-neutrals-400 text-xs mb-2">
                {t("monetization.mustHoldOn", { chain: evmChainLabel })}
              </Text>
              {/* Token picker — listed tokens for the chain + custom (#43) */}
              <View className="flex-row flex-wrap gap-2 mb-3">
                {evmLockTokens.map((tok) => {
                  const active = !gateUseCustom && !gateUseNft && (tokenGateDraft.tokenSymbol || "DHB") === tok.symbol;
                  return (
                    <TouchableOpacity accessibilityState={{ selected: active }}
                      key={tok.address}
                      onPress={() => {
                        setGateUseCustom(false);
                        setGateUseNft(false);
                        setGateError(null);
                        setTokenGateDraft((d) => ({ ...d, tokenSymbol: tok.symbol, contractAddress: tok.address }));
                      }}
                      className={`px-3 py-1.5 rounded-lg border ${
                        active ? "bg-white/15 border-white/30" : "bg-theme-neutrals-900 border-theme-neutrals-700"
                      }`}
                    >
                      <Text className={active ? "text-white text-xs font-semibold" : "text-theme-neutrals-400 text-xs"}>
                        {ppvTokenLabel(tok.symbol)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity accessibilityState={{ selected: gateUseCustom }}
                  onPress={() => {
                    setGateUseCustom(true);
                    setGateUseNft(false);
                    setGateError(null);
                    setTokenGateDraft((d) => ({ ...d, tokenSymbol: "", contractAddress: "" }));
                  }}
                  className={`px-3 py-1.5 rounded-lg border ${
                    gateUseCustom ? "bg-white/15 border-white/30" : "bg-theme-neutrals-900 border-theme-neutrals-700"
                  }`}
                >
                  <Text className={gateUseCustom ? "text-white text-xs font-semibold" : "text-theme-neutrals-400 text-xs"}>
                    {t("monetization.custom")}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityState={{ selected: gateUseNft }}
                  testID="nft-gate-chip"
                  onPress={() => {
                    setGateUseNft(true);
                    setGateUseCustom(false);
                    setGateError(null);
                    setTokenGateDraft((d) => ({ ...d, minAmount: d.nftTokenId ? d.minAmount : "1" }));
                  }}
                  className={`px-3 py-1.5 rounded-lg border ${
                    gateUseNft ? "bg-white/15 border-white/30" : "bg-theme-neutrals-900 border-theme-neutrals-700"
                  }`}
                >
                  <Text className={gateUseNft ? "text-white text-xs font-semibold" : "text-theme-neutrals-400 text-xs"}>
                    {t("copy.adf7c90284e3", { defaultValue: "Holders of an NFT" })}
                  </Text>
                </TouchableOpacity>
              </View>
              {gateUseNft && (
                <>
                  <Text className="text-theme-neutrals-400 text-xs mb-2">
                    {t("copy.6abe6e978b53", { defaultValue: "Only people who hold this NFT, or enough of its fractions, can see this. It's checked every time, so selling or sending it removes access." })}
                  </Text>
                  <TextInput
                    testID="nft-gate-input"
                    value={nftInput}
                    onChangeText={(value) => { setGateError(null); setNftInput(value); }}
                    placeholder={t("copy.c949271b11e4", { defaultValue: "NFT post link or number" })}
                    placeholderTextColor="#6F7174"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    className="h-11 px-3 rounded-xl bg-theme-neutrals-900 border border-theme-neutrals-700 text-white text-sm mb-2"
                    style={FIELD_TEXT}
                  />
                  {!!nftId && (
                    <View className="flex-row items-center mb-2" style={{ gap: 8 }}>
                      <Icon name="ShieldCheck" size={16} color="#fff" />
                      <Text className="text-white text-sm flex-1" numberOfLines={1}>
                        {nftPicked === "loading"
                          ? t("copy.99f5118fdeef", { defaultValue: "Looking it up…" })
                          : nftPicked === "missing" || !nftPicked
                            ? t("copy.85a0861a7075", { defaultValue: "We couldn't find that post" })
                            : nftPicked.minted
                              ? `${nftPicked.name} · ${nftGateLabel(nftPicked.id)}`
                              : t("copy.75f65d2210fe", { defaultValue: "That post isn't minted as an NFT yet" })}
                      </Text>
                    </View>
                  )}
                </>
              )}
              {gateUseCustom && (
                <>
                  <TextInput
                    value={tokenGateDraft.contractAddress}
                    onChangeText={(value) => {
                      setGateError(null);
                      setTokenGateDraft((d) => ({ ...d, contractAddress: value }));
                    }}
                    placeholder={t("monetization.contractPlaceholder")}
                    placeholderTextColor="#6F7174"
                    autoCapitalize="none"
                    autoCorrect={false}
                    className="h-11 px-3 rounded-xl bg-theme-neutrals-900 border border-theme-neutrals-700 text-white text-xs mb-2"
                    style={FIELD_TEXT}
                  />
                  <TextInput
                    value={tokenGateDraft.tokenSymbol}
                    onChangeText={(value) => setTokenGateDraft((d) => ({ ...d, tokenSymbol: value.toUpperCase() }))}
                    placeholder={t("monetization.symbolPlaceholder")}
                    placeholderTextColor="#6F7174"
                    autoCapitalize="characters"
                    autoCorrect={false}
                    className="h-11 px-3 rounded-xl bg-theme-neutrals-900 border border-theme-neutrals-700 text-white text-sm mb-2"
                    style={FIELD_TEXT}
                  />
                </>
              )}
            </>
          )}
          <Text className="text-theme-neutrals-400 text-xs mb-1.5">
            {gateUseNft
              ? t("copy.4b5b3ec4552e", { defaultValue: "Fractions needed" })
              : t("monetization.minimumRequired", { currency: gateCurrency })}
          </Text>
          <TextInput
            value={tokenGateDraft.minAmount}
            onChangeText={(value) => setTokenGateDraft((d) => ({ ...d, minAmount: value }))}
            placeholder="10"
            placeholderTextColor="#6F7174"
            keyboardType="decimal-pad"
            className="h-11 px-3 rounded-xl bg-theme-neutrals-900 border border-theme-neutrals-700 text-white text-sm"
          />
          {gateError && <Text className="text-white/80 text-xs mt-1.5">{gateError}</Text>}
          <View className="flex-row justify-end mt-3 gap-3">
            <TouchableOpacity onPress={cancelTokenGate} className="px-4 py-2">
              <Text className="text-theme-neutrals-400 text-sm">{t("common.cancel")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={confirmTokenGate}
              className="flex-row items-center px-4 py-2 rounded-xl overflow-hidden"
            >
              <GlassIndicator borderRadius={12} />
              <Icon name="Check" size={16} color="#fff" />
              <Text className="text-white text-sm ml-1">{t("common.confirm")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ExpandableSection>
    </View>
  );
};

export default React.memo(MonetizationPanel);
