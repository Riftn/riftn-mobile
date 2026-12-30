import React, { useCallback, useEffect, useState } from "react";
import { View, Text, TextInput } from "react-native";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDmMute } from "../../libs/dmMute";
import { useUser, useAuthActions } from "../../context/AuthContext";
import Icon from "../ui/Icon";
import CallAccessSheet from "./CallAccessSheet";
import RingtoneSheet, { useRingtoneName } from "./RingtoneSheet";
import { SettingsButton, SettingsLinkRow, SettingsToggleRow } from "./SettingsPrimitives";
import { useDmPreferences } from "../../hooks/useDmPreferences";
import { getDmUserStatus, updateListMessages, updateWhoCanCall, type WhoCanCall } from "../../services/dm/dm.api";
import { toastError } from "../../libs";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { useRtlRows } from '../../libs/rtl-rows';

const DMSettingsSection: React.FC = () => {
  const user = useUser();
  const { patchUser } = useAuthActions();
  const { t } = useTranslation();
  const rtl = useRtlRows();

  const dm = useDmPreferences("components/Settings/DMSettingsSection.tsx:fee");
  const { muted: doNotDisturb, disabled: dndDisabled, setMuted: onToggleDnd } = useDmMute();

  // "Who can call me": saved on its own, the DM switches are left alone.
  const callsRule = (user as any)?.dmSettings?.callsFrom;
  const savedCalls: WhoCanCall = callsRule === "following" || callsRule === "chosen" || callsRule === "nobody" ? callsRule : "everyone";
  const [sheet, setSheet] = useState<"calls" | "ringtone" | null>(null);
  const ringtoneName = useRingtoneName();
  const [callsFrom, setCallsFrom] = useState<WhoCanCall>(savedCalls);
  const [callsSaving, setCallsSaving] = useState(false);
  useEffect(() => { if (!callsSaving) setCallsFrom(savedCalls); }, [savedCalls, callsSaving]);
  const pickCalls = useCallback(async (next: WhoCanCall) => {
    const address = (((user as any)?.walletAddress || (user as any)?.address || "") as string).toLowerCase();
    if (!address || next === callsFrom || callsSaving) return;
    const before = callsFrom;
    setCallsFrom(next);
    setCallsSaving(true);
    try {
      await updateWhoCanCall(address, next);
      patchUser((prev: any) => ({ dmSettings: { ...(prev?.dmSettings || {}), callsFrom: next } } as any)).catch(() => {});
    } catch (e) {
      setCallsFrom(before);
      toastError(e, t("settings.failedUpdateDmPrefs"));
    } finally {
      setCallsSaving(false);
    }
  }, [user, callsFrom, callsSaving, patchUser, t]);

  const me = (((user as any)?.walletAddress || (user as any)?.address || "") as string).toLowerCase();
  const queryClient = useQueryClient();
  const listKey = ["dm-list-messages", me];
  const listMessages = useQuery({
    queryKey: listKey,
    queryFn: async () => {
      const raw: any = await getDmUserStatus(me);
      return (raw?.data ?? raw?.result ?? raw)?.listMessages !== false;
    },
    enabled: !!me,
  });
  const saveListMessages = useMutation({
    mutationFn: (on: boolean) => updateListMessages(me, on),
    onMutate: (on) => { queryClient.setQueryData(listKey, on); },
    onError: (e, on) => { queryClient.setQueryData(listKey, !on); toastError(e, t("settings.failedUpdateDmPrefs")); },
  });

  return (
    <>
      <Text className="text-theme-neutrals-400 text-sm font-medium mb-2">
        {t("settings.dmSectionTitle")}
      </Text>
      <View className="-mx-4">
        <SettingsToggleRow icon="MessageEnvelope" label={t("settings.dmEnableLabel")} value={dm.dmsEnabled} onValueChange={dm.setDmsEnabled} />
        <SettingsToggleRow icon="UserPlus" label={t("dm.newPeople")} value={dm.allowNew} onValueChange={dm.setAllowNew} disabled={!dm.dmsEnabled} />
        <View className="px-4 py-2">
          {/* Charging per message is a paid feature the App Store build leaves out. */}
          {DIGITAL_PURCHASES_ENABLED && <>
          <View className="flex-row items-center mb-2">
            <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
              <Icon name="Coins" size={20} color="#8B8D90" />
            </View>
            <View className="flex-1">
              <Text className="text-white text-base leading-5 font-medium">{t("dm.messagePrice")}</Text>
            </View>
          </View>
          <View className={`${rtl ? "flex-row-reverse mr-8" : "flex-row ml-8"} items-center`} style={{ gap: 8 }}>
            <TextInput
              value={dm.fee}
              onChangeText={dm.onChangeFee}
              onBlur={() => void dm.saveFee()}
              onSubmitEditing={() => void dm.saveFee()}
              returnKeyType="done"
              keyboardType="numeric"
              placeholder="0"
              placeholderTextColor="#6b7280"
              accessibilityLabel={t("dm.messagePrice")}
              className="flex-1 text-white border border-white/10 bg-white/5 rounded-[12px] px-3.5 h-11 text-sm"
            />
            <SettingsButton label={t("common.save")} disabled={!dm.canSaveFee} busy={dm.feeSaving} onPress={() => void dm.saveFee()} />
          </View>
          </>}
        </View>
        <SettingsLinkRow
          icon="Phone"
          label={t("settings.whoCanCall", { defaultValue: "Who can call me" })}
          value={callsFrom === "everyone" ? t("settings.callsEveryone", { defaultValue: "Everyone" })
            : callsFrom === "following" ? t("settings.callsFollowing", { defaultValue: "People I follow" })
              : callsFrom === "chosen" ? t("callList.heading")
                : t("settings.callsNobody", { defaultValue: "Nobody" })}
          onPress={() => setSheet("calls")}
        />
        <SettingsLinkRow
          icon="BellRing"
          label={t("ringtone.title")}
          value={ringtoneName}
          onPress={() => setSheet("ringtone")}
        />
        <SettingsToggleRow icon="List" label={t("settings.listMessages")} value={listMessages.data !== false} onValueChange={(on) => saveListMessages.mutate(on)} disabled={listMessages.data === undefined || saveListMessages.isPending} />
        <SettingsToggleRow icon="BellOff" label={t('settings.doNotDisturb')} value={doNotDisturb} onValueChange={onToggleDnd} disabled={dndDisabled} />
      </View>
      <CallAccessSheet visible={sheet === "calls"} onClose={() => setSheet(null)} value={callsFrom} onPick={next => void pickCalls(next)} />
      <RingtoneSheet visible={sheet === "ringtone"} onClose={() => setSheet(null)} />
    </>
  );
};

export default DMSettingsSection;
