import { useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import i18n from "i18next";
import { toast } from "sonner-native";
import { useAppTheme } from "../../context/ThemeContext";
import { isDefaultTheme } from "../../hooks/useAppPrefs";
import { toastInfo } from "../../libs/toast";
import { bootRevealed } from "../../libs/bootReveal";
import { christmasIntroStartedAt } from "../Christmas/christmasSeen";
import { ScreenNames } from "../../navigation/ScreenNames";
import { navigationRef } from "../../App";

export const WINTER_NOTICE_KEY = "dehub.winterNotice";
const DELAY_MS = 2_500;
const STAY_MS = 15_000;
/** The December intro is over by now. */
const INTRO_MS = 7_000;
const FEED_SCREENS = new Set<string>([ScreenNames.Home, ScreenNames.Explore]);

/**
 * Once per phone: tells people who got Winter Drops as the default that it is
 * on, with a button back to System. Anyone who picked Winter never sees it.
 * Same as web's components/app/winter/WinterDefaultToast.tsx.
 */
export default function WinterDefaultToastHost() {
  const { themeChoice, setTheme } = useAppTheme();
  const eligible = themeChoice === "winter" && isDefaultTheme();

  useEffect(() => {
    if (!eligible) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = async () => {
      const route = navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
      const introPlaying = Date.now() - christmasIntroStartedAt() < INTRO_MS;
      if (!bootRevealed || introPlaying || !route || !FEED_SCREENS.has(route)) {
        timer = setTimeout(attempt, DELAY_MS);
        return;
      }
      const seen = await AsyncStorage.getItem(WINTER_NOTICE_KEY).catch(() => "1");
      if (stopped || seen !== null || !isDefaultTheme()) return;
      AsyncStorage.setItem(WINTER_NOTICE_KEY, "1").catch(() => {});
      const shown = toastInfo(i18n.t("winterDefault.title", { defaultValue: "Winter Drops is on" }), {
        description: i18n.t("winterDefault.body", { defaultValue: "Riftn has a new look for winter. Change it any time in Settings." }),
        duration: STAY_MS,
        actionLabel: i18n.t("winterDefault.turnOff", { defaultValue: "Turn off" }),
        onActionPress: () => {
          toast.dismiss(shown);
          setTheme("system");
        },
      });
    };
    timer = setTimeout(attempt, DELAY_MS);
    return () => { stopped = true; clearTimeout(timer); };
  }, [eligible, setTheme]);

  return null;
}
