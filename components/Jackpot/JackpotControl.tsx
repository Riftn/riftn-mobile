import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { BarGlass, WHITE, WhiteKey, footStyles } from "../Stories/CardFoot";
import { useUser } from "../../context/AuthContext";
import { formatTokens, useJackpotStatus } from "../../libs/jackpot";
import { tokenLabel } from "../../libs/token-label";

/** The foot under the jackpot in the Stories viewer: what an entry costs, or that you are in, beside the key that opens it. */
export default function JackpotControl({ onPress, label }: { onPress: () => void; label: string }) {
  const { t, i18n } = useTranslation();
  const { data } = useJackpotStatus(!!useUser());
  const open = data?.status === "open" && Date.parse(data.drawAt) > Date.now() + data.offset;
  const enter = open && !data.you?.entered && !data.you?.reason;
  const said = data?.you?.entered ? t("jackpotPage.youreIn", { defaultValue: "You're in" })
    : open ? `${formatTokens(data.entry, i18n.language)} ${tokenLabel()}`
    : data?.result ? t("jackpotPage.merry", { defaultValue: "Merry Christmas!" })
    : data ? t("jackpotPage.closed", { defaultValue: "Entries are closed" }) : "";
  return (
    <>
      <View style={footStyles.bar}>
        <BarGlass />
        {data?.you?.entered ? <Icon name="Check" size={20} color={WHITE} />
          : open ? <Text style={footStyles.barQuiet}>{t("jackpotPage.entryLabel", { defaultValue: "Entry" })}</Text> : null}
        <Text style={footStyles.barText} numberOfLines={1}>{said}</Text>
      </View>
      <WhiteKey onPress={onPress} label={enter ? t("jackpotPage.enter", { defaultValue: "Enter the jackpot" }) : label}
        word={enter ? t("stories.do.enter", { defaultValue: "Enter" }) : t("stories.do.open", { defaultValue: "Open" })} />
    </>
  );
}
