import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import GlassToast from "../ui/GlassToast";
import CustomSwitch from "../ui/CustomSwitch";
import { useAppTheme } from "../../context/ThemeContext";
import type { AppThemeName } from "../../theme/colors";

const TOAST_ID = "festive-invite";
const STAY_MS = 15_000;

type FestiveInviteCardProps = { onFlip: (on: boolean) => void };

export const FestiveInviteCard: React.FC<FestiveInviteCardProps> = ({ onFlip }) => {
  const { t } = useTranslation();
  // From the theme itself: going between a light and a dark theme rebuilds the
  // card, and a choice kept here would be lost with it.
  const on = useAppTheme().themeChoice === "winter";
  const theme = t("settings.winter", { defaultValue: "Winter Drops" });
  const flip = () => onFlip(!on);

  return (
    <GlassToast
      title={t("winterDefault.title", { defaultValue: "Riftn has a new look for Christmas" })}
      onClose={() => toast.dismiss(TOAST_ID)}
    >
      <TouchableOpacity activeOpacity={0.85} onPress={flip} accessible={false}>
        <View
          className="mt-3 min-h-11 w-full flex-row items-center justify-between rounded-xl bg-white/10 px-3"
          style={{ borderWidth: 1, borderColor: "rgba(255,255,255,0.2)" }}
        >
          <Text className="text-sm font-semibold text-white">{theme}</Text>
          <CustomSwitch value={on} onValueChange={flip} accessibilityLabel={theme} />
        </View>
      </TouchableOpacity>
    </GlassToast>
  );
};

/**
 * The switch puts Winter Drops on; off again gives back the theme they had.
 * Same as web's components/app/winter/FestiveInviteToast.tsx.
 */
export function showFestiveInviteToast(current: AppThemeName, setTheme: (theme: AppThemeName) => void) {
  return toast.custom(
    <FestiveInviteCard onFlip={(on) => setTheme(on ? "winter" : current)} />,
    { id: TOAST_ID, duration: STAY_MS },
  );
}
