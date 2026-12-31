import { useTranslation as _useCopy } from 'react-i18next';
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, TouchableOpacity, View } from "react-native";
import GlassModal from "../ui/GlassModal";
import DpayTopUpForm from "./DpayTopUpForm";
import NearIntentBuy from "./NearIntentBuy";
import TokenLaunchNotify from "../TokenLaunch/TokenLaunchNotify";
import { DHB_SALES_PAUSED } from "../../libs/dhb-sales";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { useThemeRootStyle } from "../../context/ThemeContext";
import { useAppTokensEnabled } from "../../hooks/useAppTokens";
import { useQuickClose } from "../../hooks/useQuickClose";
import BuyTokensSheet from "../Wallet/BuyTokensSheet";
import { BuyTokensHeader } from "../Wallet/BuyTokensDial";
import PeerEstimate from "./PeerEstimate";

/** Buy Tokens without leaving the screen: the same choices as the wallet's Buy tab, Apple's packs in the App Store build. */

export default function BuyDhbSheet({ visible, onClose, onDelivered, initialMethod = "card", atLeast }: {
  visible: boolean;
  onClose: () => void;
  onDelivered?: () => void;
  initialMethod?: "card" | "crypto";
  /** Tokens still needed: opens on the smallest pack that covers it. */
  atLeast?: number;
}) {
  const { t: _copy } = _useCopy();
  const [method, setMethod] = useState<"card" | "crypto">(initialMethod);
  const { t } = useTranslation();
  const { shown, close } = useQuickClose(visible, onClose);
  const delivered = () => { onDelivered?.(); close(); };
  const appTokens = useAppTokensEnabled();
  const rootStyle = useThemeRootStyle();
  if (DHB_SALES_PAUSED && appTokens && !DIGITAL_PURCHASES_ENABLED) {
    return <BuyTokensSheet open={visible} onClose={onClose} onCredited={() => { onDelivered?.(); onClose(); }} atLeast={atLeast} />;
  }
  if (DHB_SALES_PAUSED) {
    return (
      <GlassModal visible={shown} onClose={close} presentation="bottom" maxHeight="90%" scrollable dragFromContent
        header={appTokens ? <View className="px-4 pb-1 pt-4"><BuyTokensHeader onClose={close} /></View> : undefined}>
        <View className="pb-6" style={rootStyle}>
          {appTokens ? (
            visible && <PeerEstimate appTokens onCredited={delivered} atLeast={atLeast} />
          ) : <TokenLaunchNotify inSheet />}
        </View>
      </GlassModal>
    );
  }
  return (
    <GlassModal visible={shown} onClose={close} presentation="bottom" maxHeight="90%" scrollable dragFromContent>
      <View className="p-5">
        <Text className="text-2xl font-bold mb-1" style={{ color: '#fff' }}>{t("superpowers.getDhb")}</Text>
        <Text className="text-white/60 text-xs mb-4">{t("superpowers.holdToUnlock")}</Text>
        <View className="flex-row gap-2 mb-4">
          {(["card", "crypto"] as const).map(option => (
            <TouchableOpacity accessibilityState={{ selected: method === option }} key={option} onPress={() => setMethod(option)}
              className={`flex-1 h-11 rounded-xl border items-center justify-center ${method === option ? "bg-white border-white" : "bg-white/5 border-white/10"}`}>
              <Text className="font-semibold" style={{ color: method === option ? '#000000' : '#FFFFFF' }}>{option === "card" ? _copy("copy.be3702e3f1af", { defaultValue: "Card" }) : _copy("copy.df12b8f89b61", { defaultValue: "Crypto" })}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {method === "card" ? <DpayTopUpForm embedded onDelivered={delivered} /> :
          <NearIntentBuy active initialDhbAmount={1} onDelivered={delivered} />}
        <TouchableOpacity onPress={close} className="h-11 mt-4 rounded-xl bg-white/10 items-center justify-center">
          <Text className="font-semibold" style={{ color: '#fff' }}>{t("profile.back")}</Text>
        </TouchableOpacity>
      </View>
    </GlassModal>
  );
}
