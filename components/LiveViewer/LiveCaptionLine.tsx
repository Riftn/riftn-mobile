import React, { memo, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsOptionModal } from "../Settings/SettingsPrimitives";
import { CAPTION_LANGUAGES, setCaptionLanguage, useCaptionLanguage } from "../../hooks/useStageCaptions";

const AS_SPOKEN = "source";

/** What is being said, over the picture. Tapping the words picks another language. */
function LiveCaptionLine({ text, bottom, inset = 56, leftSec, onAsk }: {
  text: string | null; bottom: number; inset?: number;
  /** Paid time left, shown with the languages. `onAsk` reads it again. */
  leftSec: number; onAsk: () => void;
}) {
  const { t } = useTranslation();
  const language = useCaptionLanguage();
  const [picking, setPicking] = useState(false);
  const options = useMemo(
    () => [{ value: AS_SPOKEN, label: t("stages.asSpoken") }, ...CAPTION_LANGUAGES.map((l) => ({ value: l.code, label: l.name }))],
    [t],
  );
  return (
    <>
      {text ? (
        <View pointerEvents="box-none" style={{ position: "absolute", left: inset, right: inset, bottom, alignItems: "center", zIndex: 6 }}>
          <Pressable
            onPress={() => { onAsk(); setPicking(true); }}
            accessibilityRole="button"
            accessibilityHint={t("stages.language")}
            accessibilityLiveRegion="polite"
            testID="live-caption"
          >
            <View className="dark-surface" style={{ borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "rgba(0,0,0,0.75)" }}>
              <Text numberOfLines={4} style={{ color: "#fff", fontSize: 17, lineHeight: 23, fontWeight: "600", textAlign: "center" }}>{text}</Text>
            </View>
          </Pressable>
        </View>
      ) : null}
      <SettingsOptionModal
        visible={picking}
        onClose={() => setPicking(false)}
        title={`${t("stages.language")} · ${t("liveCaptions.left", { count: Math.ceil(leftSec / 60) })}`}
        value={language ?? AS_SPOKEN}
        options={options}
        onSelect={(code) => { setCaptionLanguage(code === AS_SPOKEN ? null : code); setPicking(false); }}
      />
    </>
  );
}

export default memo(LiveCaptionLine);
