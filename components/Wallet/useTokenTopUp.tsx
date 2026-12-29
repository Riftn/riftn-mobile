import React, { useState } from "react";
import { useNavigation } from "@react-navigation/native";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { ScreenNames } from "../../navigation/ScreenNames";
import BuyTokensSheet from "./BuyTokensSheet";

/**
 * "Buy tokens" from inside a payment sheet. Android opens the wallet's Buy tab,
 * which takes any currency; the App Store build sells tokens through Apple
 * only, then comes back. Hide your own sheet while `showing`, and render `sheet`.
 */
export function useTokenTopUp(close: () => void) {
  const navigation = useNavigation<any>();
  const [showing, setShowing] = useState(false);
  const open = () => {
    if (!DIGITAL_PURCHASES_ENABLED) return setShowing(true);
    close();
    navigation.navigate(ScreenNames.Dpay, { initialTab: "buy" });
  };
  return { open, showing, sheet: showing ? <BuyTokensSheet open onClose={() => setShowing(false)} /> : null };
}
