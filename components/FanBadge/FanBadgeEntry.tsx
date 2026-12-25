/**
 * The way into the fan badge picker (Requests c82c50aa): one row with the
 * badge, in the menu's Money tab, the Staking tab and the owner's Badge
 * Museum. Twin of web's components/app/fan-badge/FanBadgeEntry. Signed out:
 * nothing.
 */
import React, { useContext, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { NavigationContext } from "@react-navigation/native";
import Icon from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import { useMyFanBadge, type FanBadgeDemo } from "../../hooks/useFanBadge";
import { DEFAULT_FAN_BADGE, fanCountryName } from "../../libs/fanBadge";
import { ScreenNames } from "../../navigation/ScreenNames";
import { FanBadgeArt } from "./FanBadgeArt";
import { FanBadgeSheet } from "./FanBadgeSheet";

interface FanBadgeEntryProps {
  /** Runs before going to Staking (the menu closes itself first). */
  onLeave?: () => void;
  demo?: FanBadgeDemo;
  startOpen?: boolean;
  /** Set where the row sits in a sheet: that sheet hides itself and shows the picker, so the two never stack. */
  onOpen?: () => void;
}

export function FanBadgeEntry({ onLeave, demo, startOpen, onOpen }: FanBadgeEntryProps) {
  const { t, i18n } = useTranslation();
  const { isLight } = useAppTheme();
  // Read softly: previews and tests draw this outside a navigator.
  const navigation = useContext(NavigationContext) as any;
  const { address, state } = useMyFanBadge(demo);
  const [open, setOpen] = useState(!!startOpen);
  if (!address) return null;

  const badge = state?.badge ?? null;
  const staker = !!state?.staker;
  const sub = !state
    ? " "
    : !staker
      ? t("fanBadge.lockedHint")
      : badge
        ? fanCountryName(badge.country, i18n.language)
        : t("fanBadge.pickHint");
  const muted = isLight ? "hsla(240, 8%, 5%, 0.6)" : "hsla(0, 0%, 100%, 0.6)";

  const goStake = () => {
    setOpen(false);
    onLeave?.();
    navigation?.navigate(ScreenNames.Dpay, { initialTab: "stake" });
  };

  return (
    <>
      <Pressable
        testID="fan-badge-entry"
        accessibilityRole="button"
        accessibilityLabel={t("fanBadge.title")}
        onPress={() => (onOpen ? onOpen() : setOpen(true))}
        style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: isLight ? "hsla(240, 8%, 5%, 0.1)" : "hsla(0, 0%, 100%, 0.1)",
            backgroundColor: isLight ? "hsla(240, 8%, 5%, 0.04)" : "hsla(0, 0%, 100%, 0.04)",
          }}
        >
          <View style={{ opacity: state && !staker ? 0.6 : 1 }}>
            <FanBadgeArt badge={badge ?? DEFAULT_FAN_BADGE} size={40} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text className="text-white" style={{ fontSize: 14, fontWeight: "600" }}>{t("fanBadge.title")}</Text>
            <Text className="text-white/60" numberOfLines={1} style={{ fontSize: 12, marginTop: 2 }}>{sub}</Text>
          </View>
          <Icon name={state && !staker ? "Lock" : "ChevronRight"} size={16} color={muted} />
        </View>
      </Pressable>
      {open ? <FanBadgeSheet onClose={() => setOpen(false)} onStake={goStake} demo={demo} /> : null}
    </>
  );
}
