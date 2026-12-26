import { useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import i18n from "i18next";
import { toast } from "sonner-native";
import { useAppTheme } from "../../context/ThemeContext";
import { isDefaultTheme, WINTER_NOTICE_KEY } from "../../hooks/useAppPrefs";
import { holdForNotice, toastInfo } from "../../libs/toast";
import { bootRevealed } from "../../libs/bootReveal";
import { christmasIntroStartedAt } from "../Christmas/christmasSeen";
import { isChristmasDecorSeason } from "../../libs/christmasDecor";
import { showFestiveInviteToast } from "./FestiveInviteToast";
import { ScreenNames } from "../../navigation/ScreenNames";
import { navigationRef } from "../../App";

const DELAY_MS = 2_500;
const STAY_MS = 15_000;
/** The December intro is over by now. */
const INTRO_MS = 7_000;
const FEED_SCREENS = new Set<string>([ScreenNames.Home, ScreenNames.Explore]);

/**
 * Once per phone: tells people who got Winter Drops as the default that it is
 * on, with a button back to System, and asks people on a theme they picked to
 * get festive while it is Christmas. Anyone who picked Winter never sees
 * either, and whoever turned Winter off is never asked to put it back on.
 * Same as web's components/app/winter/WinterDefaultToast.tsx.
 */
export default function WinterDefaultToastHost() {
  const { themeChoice, setTheme } = useAppTheme();
  const eligible = themeChoice === "winter" ? isDefaultTheme() : isChristmasDecorSeason();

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
      if (stopped || seen !== null || (themeChoice === "winter" && !isDefaultTheme())) return;
      AsyncStorage.setItem(WINTER_NOTICE_KEY, "1").catch(() => {});
      holdForNotice(STAY_MS);
      if (themeChoice !== "winter") {
        showFestiveInviteToast(themeChoice, setTheme);
        return;
      }
      const shown = toastInfo(i18n.t("winterDefault.title", { defaultValue: "Riftn has a new look for Christmas" }), {
        description: i18n.t("winterDefault.body", { defaultValue: "Winter Drops is on. Change it any time in Settings." }),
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
  }, [eligible, setTheme, themeChoice]);

  return null;
}
