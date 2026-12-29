/**
 * Live Studio's chat bot on a phone. The twin of riftn-web's StreamBotPanel:
 * a co-host for the creator's own stream chat that says hi to new people,
 * answers questions from what the creator writes here, catches late joiners
 * up and wakes a quiet chat. Off until switched on.
 */
import { CharCount } from "../ui/CharCount";
import LoadErrorState from "../ui/LoadErrorState";
import React, { useEffect, useState } from "react";
import { Text, TextInput, TouchableOpacity, View } from "react-native";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toastError, toastSuccess } from "../../libs";
import {
  getMyStreamBot,
  saveMyStreamBot,
  STREAM_BOT_ABOUT_MAX,
  type StreamBotChattiness,
  type StreamBotPersonality,
  type StreamBotSettings,
} from "../../services/livechat.service";
import { Chips, Label } from "./WidgetSettingsForm";
import PageContentSkeleton from "../common/PageContentSkeleton";

const myStreamBotKey = ["my-stream-bot"] as const;
const PERSONALITIES: StreamBotPersonality[] = ["chill", "hype", "funny", "formal"];
const CHATTINESS: StreamBotChattiness[] = ["quiet", "normal", "lots"];

function Row({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <SwitchLine className={`flex-row items-center justify-between gap-4 ${disabled ? "opacity-50" : ""}`}>
      <Text className="flex-1 text-white text-sm font-medium">{label}</Text>
      <CustomSwitch value={value} onValueChange={onChange} disabled={disabled} accessibilityLabel={label} />
    </SwitchLine>
  );
}

// Memoised: the studio screen re-renders on every drag frame and key typed in
// its overlay editor, and this section's props do not change with those.
export const StreamBotEditor = React.memo(function StreamBotEditor() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data, isLoading, refetch } = useQuery({ queryKey: myStreamBotKey, queryFn: getMyStreamBot, staleTime: 15_000 });
  const [settings, setSettings] = useState<StreamBotSettings | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (data && !dirty) setSettings(data);
  }, [data, dirty]);

  const save = useMutation({
    mutationFn: (next: StreamBotSettings) => saveMyStreamBot(next),
    onSuccess: (saved) => {
      queryClient.setQueryData(myStreamBotKey, saved);
      setSettings(saved);
      setDirty(false);
      toastSuccess(t("liveStudio.bot.saved"));
    },
    onError: () => toastError(t("liveStudio.bot.saveFailed")),
  });

  const change = (patch: Partial<StreamBotSettings>) => {
    setSettings((s) => (s ? { ...s, ...patch } : s));
    setDirty(true);
  };

  if (isLoading) return <PageContentSkeleton section shape="controls" count={4} style={{ paddingHorizontal: 0 }} />;
  if (!settings) {
    return <LoadErrorState compact onRetry={refetch} />;
  }

  return (
    <View className="gap-4">
      <Row
        label={t("liveStudio.bot.enabled")}
        value={settings.enabled}
        // On/off saves straight away: it is the one setting people flip mid-stream.
        onChange={(v) => {
          const next = { ...settings, enabled: v };
          setSettings(next);
          save.mutate(next);
        }}
      />

      <View className={settings.enabled ? "gap-4" : "gap-4 opacity-60"}>
        <View>
          <Label>{t("liveStudio.bot.about")}</Label>
          <TextInput
            className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-white text-sm"
            multiline
            maxLength={STREAM_BOT_ABOUT_MAX}
            value={settings.about}
            placeholder={t("liveStudio.bot.aboutPlaceholder")}
            placeholderTextColor="hsla(0, 0%, 60%, 1)"
            onChangeText={(about) => change({ about })}
            style={{ minHeight: 96, textAlignVertical: "top" }}
          />
          <View className="flex-row justify-end mt-1.5">
            <CharCount className="text-theme-neutrals-500 text-xs" length={settings.about.length} max={STREAM_BOT_ABOUT_MAX} />
          </View>
        </View>
        <View>
          <Label>{t("liveStudio.bot.personality")}</Label>
          <Chips
            value={settings.personality}
            options={PERSONALITIES.map((p) => ({ value: p, label: t(`liveStudio.bot.personalities.${p}`) }))}
            onChange={(personality) => change({ personality })}
          />
        </View>
        <View>
          <Label>{t("liveStudio.bot.chattiness")}</Label>
          <Chips
            value={settings.chattiness}
            options={CHATTINESS.map((c) => ({ value: c, label: t(`liveStudio.bot.chattinessLevels.${c}`) }))}
            onChange={(chattiness) => change({ chattiness })}
          />
        </View>
        <Row label={t("liveStudio.bot.greet")} value={settings.greet} onChange={(greet) => change({ greet })} />
        <Row label={t("liveStudio.bot.answer")} value={settings.answer} onChange={(answer) => change({ answer })} />
        <Row label={t("liveStudio.bot.catchUp")} value={settings.catchUp} onChange={(catchUp) => change({ catchUp })} />
        <Row
          label={t("liveStudio.bot.wakeQuiet")}
          value={settings.wakeQuiet && settings.chattiness !== "quiet"}
          disabled={settings.chattiness === "quiet"}
          onChange={(wakeQuiet) => change({ wakeQuiet })}
        />
        <Row
          label={t("liveStudio.bot.commandButtons")}
          value={settings.commandButtons}
          onChange={(commandButtons) => change({ commandButtons })}
        />
      </View>

      <Text className="text-theme-neutrals-500 text-xs">{t("liveStudio.bot.safety")}</Text>

      <View className="flex-row items-center justify-end gap-3">
        {dirty ? <Text className="text-theme-neutrals-400 text-xs">{t("liveStudio.unsaved")}</Text> : null}
        <TouchableOpacity
          disabled={!dirty || save.isPending}
          onPress={() => save.mutate(settings)}
          className={`px-4 h-9 rounded-[10px] bg-white items-center justify-center ${!dirty || save.isPending ? "opacity-50" : ""}`}
        >
          <Text className="text-black text-xs font-semibold">{save.isPending ? t("liveStudio.saving") : t("liveStudio.bot.save")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
});
