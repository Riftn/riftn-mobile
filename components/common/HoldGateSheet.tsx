import { ppvTokenLabel } from '../../libs/token-label';
/**
 * Hold-gated post sheet: shows what the post needs and re-reads the viewer's
 * balances on "Verify & Unlock". Port of web's locked drawer +
 * VerifyUnlockButton.
 *
 * The app decides the gate locally from the signed-in user's Tokens and
 * balanceData (libs/validators.util), so verifying means refreshing both and
 * reading the gate again. Falling short offers to buy Tokens.
 */
import { openWebPurchase } from "./WebPurchaseLink";
import { TOKEN_SPENDING_ENABLED, usePurchaseOfferVisible } from "../../config/storefront";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import BuyDhbSheet from "../Dpay/BuyDhbSheet";
import { useThemeRootStyle } from "../../context/ThemeContext";
import { useAuthActions, useAuthState, useUser } from "../../context/AuthContext";
import { heldAppTokens, useStreamAccessInfo } from "../../libs/validators.util";
import { isDhbHoldingsGate, ownedDhbHoldings } from "../../libs/holdings-gate";
import { APP_TOKENS_QUERY_KEY, useAppTokens } from "../../hooks/useAppTokens";
import { formatCompactNumber } from "../../libs/numbers.util";
import { toastSuccess } from "../../libs/toast";
import { ScreenNames } from "../../navigation/ScreenNames";
import { markNftGateUnlocked, nftGateCollection, nftGateIdOf, readNftGateBalance } from "../../libs/nft-gate";
import { ethersService } from "../../services/ethers.service";
import { useOnOpen } from "../../hooks/useOnOpen";

interface Props {
  visible: boolean;
  onClose: () => void;
  /** The post, as FeedCard and the gate helpers read it. */
  post: any;
}

export default function HoldGateSheet({ visible, onClose, post }: Props) {
  const showPurchaseOffer = usePurchaseOfferVisible();
  const { t } = useTranslation();
  const rootStyle = useThemeRootStyle();
  const navigation = useNavigation<any>();
  const user = useUser() as any;
  const { isSignedIn } = useAuthState();
  const { requireAuth, refreshUser } = useAuthActions();
  const access = useStreamAccessInfo(post);
  const queryClient = useQueryClient();
  const locked = !!access?.streamStatus?.isLockedWithLockContent;

  const info = post?.streamInfo || {};
  const needed = Number(info.lockContentAmount ?? info.lockAmount ?? 0);
  const symbol: string = info.lockContentTokenSymbol || "DHB";
  const isDhb = isDhbHoldingsGate(
    symbol,
    info.lockContentContractAddress,
    Array.isArray(info.lockContentChainIds) ? info.lockContentChainIds : [info.lockContentChainIds ?? 8453],
  );

  const { data: appTokens } = useAppTokens(visible && isDhb);
  const displaySymbol = isDhb ? ppvTokenLabel(symbol) : symbol;
  // Holders of one NFT: verify reads that NFT's balance on its own chain.
  const nftId = nftGateIdOf(info);
  const [nftShort, setNftShort] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);
  const closedRef = useRef(false);

  useOnOpen(visible, () => {
    setChecking(false);
    setChecked(false);
    setNftShort(false);
    setBuyOpen(false);
  });
  useEffect(() => {
    if (!visible) closedRef.current = false;
  }, [visible]);

  // After a refresh, the gate is read again from the fresh balances.
  useEffect(() => {
    if (!visible || !checked || checking || closedRef.current) return;
    if (!locked) {
      closedRef.current = true;
      toastSuccess(t("copy.3aefdd5f5915", { defaultValue: "Content unlocked!" }));
      onClose();
    }
  }, [visible, checked, checking, locked, onClose, t]);

  const verify = () => {
    if (!isSignedIn) {
      requireAuth(() => {});
      return;
    }
    setChecking(true);
    setChecked(false);
    if (nftId) {
      const wallet: string | undefined = user?.walletAddress || user?.address;
      const chainId = Number(Array.isArray(info.lockContentChainIds) ? info.lockContentChainIds[0] : info.lockContentChainIds) || 8453;
      const contract = nftGateCollection(chainId, info.lockContentContractAddress);
      setNftShort(false);
      (async () => {
        const held = wallet && contract
          ? await readNftGateBalance(ethersService.getProvider(chainId), contract, wallet, nftId)
          : null;
        if (held !== null && held >= Math.max(1, Math.ceil(needed))) {
          markNftGateUnlocked(wallet as string, post?.tokenId);
        } else {
          setNftShort(true);
        }
      })().finally(() => {
        setChecking(false);
        setChecked(true);
      });
      return;
    }
    Promise.allSettled([refreshUser(), queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] })])
      .finally(() => {
        setChecking(false);
        setChecked(true);
      });
  };

  const held = isDhb ? ownedDhbHoldings(user?.balanceData ?? []) + heldAppTokens(appTokens) : null;
  const short = checked && !checking && locked;

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent blurIntensity={50}>
      <View style={[{ paddingHorizontal: 16, paddingBottom: 28, gap: 14 }, rootStyle]}>
        <View style={{ alignItems: "center", paddingTop: 12 }}>
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.2)" }} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name="Lock" size={18} color="#fff" />
          <Text className="text-white text-lg font-semibold">{t("drawers.gatedTitle", { defaultValue: "Gated content" })}</Text>
        </View>

        {needed > 0 && (
          <View
            className="border border-white/10"
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 16, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.05)" }}
          >
            <Text className="text-white text-sm">{t("drawers.mustHoldToView", { defaultValue: "Must hold to view" })}</Text>
            <Text className="text-white text-lg font-bold">
              {formatCompactNumber(needed)} {displaySymbol}
            </Text>
          </View>
        )}

        {!(needed > 0) && (
          <Text className="text-white/60 text-sm" style={{ textAlign: "center" }}>
            {t("drawers.gatedDescription", { defaultValue: "Hold the required tokens to view this." })}
          </Text>
        )}

        <Pressable
          onPress={checking ? undefined : verify}
          className="border border-white/15"
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 13, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.12)", opacity: checking ? 0.6 : 1 }}
          accessibilityRole="button"
        >
          {checking ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="ShieldCheck" size={16} color="#fff" />}
          <Text className="text-white text-sm font-semibold">
            {checking
              ? t("copy.48201f5584e2", { defaultValue: "Checking your balance…" })
              : t("copy.ff701a069af2", { defaultValue: "Verify & unlock" })}
          </Text>
        </Pressable>

        {nftId && nftShort && !checking && (
          <Text className="text-red-400 text-xs" style={{ textAlign: "center" }}>
            {t("copy.d936cc7bbca7", { defaultValue: "You don't hold this NFT yet. Get it, or enough of its fractions, to unlock this." })}
          </Text>
        )}

        {nftId && (
          <Pressable
            onPress={() => {
              onClose();
              navigation.navigate(ScreenNames.FeedDetail, { tokenId: nftId });
            }}
            className="border border-white/20"
            style={{ alignItems: "center", paddingVertical: 13, borderRadius: 14 }}
            accessibilityRole="button"
          >
            <Text className="text-white text-sm font-semibold">{t("copy.1cc4d68c38ef", { defaultValue: "View the NFT" })}</Text>
          </Pressable>
        )}

        {short && !nftId && (
          <>
            <Text className="text-red-400 text-xs" style={{ textAlign: "center" }}>
              {held !== null
                ? t("postGate.holdShort", {
                    held: formatCompactNumber(held),
                    needed: formatCompactNumber(needed),
                    symbol: displaySymbol,
                  })
                : t("postGate.holdShortUnknown", { needed: formatCompactNumber(needed), symbol: displaySymbol })}
            </Text>
            {isDhb && (TOKEN_SPENDING_ENABLED || showPurchaseOffer) && (
              <Pressable
                onPress={() => {
                  if (TOKEN_SPENDING_ENABLED) { setBuyOpen(true); return; }
                  onClose();
                  openWebPurchase("/app/buy");
                }}
                style={{ alignSelf: "center", paddingHorizontal: 18, minHeight: 44, justifyContent: "center", borderRadius: 12, backgroundColor: "rgba(255,255,255,0.1)" }}
              >
                <Text className="text-white text-xs font-semibold">{t("badgeShowcase.buyTokens")}</Text>
              </Pressable>
            )}
          </>
        )}
      </View>
      {isDhb && TOKEN_SPENDING_ENABLED && (
        <BuyDhbSheet visible={visible && buyOpen} onClose={() => setBuyOpen(false)} onDelivered={verify} />
      )}
    </GlassModal>
  );
}
