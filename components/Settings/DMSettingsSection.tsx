import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, TextInput, ActivityIndicator, Pressable, Keyboard } from "react-native";
import { useTranslation } from "react-i18next";
import { useDmMute } from "../../libs/dmMute";
import { useUser, useAuthActions } from "../../context/AuthContext";
import Icon from "../ui/Icon";
import CustomSwitch from "../ui/CustomSwitch";
import {
  DmAction,
  DmDisableStatus,
} from "../../services/enums/dm-preferences.enum";
import { updateDmUserStatus, updateWhoCanCall, type WhoCanCall } from "../../services/dm/dm.api";
import { toastError, toastInfo } from "../../libs";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { useRtlRows } from '../../libs/rtl-rows';

const DMSettingsSection: React.FC = () => {
  const user = useUser();
  const { patchUser } = useAuthActions();
  const { t } = useTranslation();
  const rtl = useRtlRows();

  const initial = useMemo(() => {
    const disables = ((user as any)?.dmSettings?.disables || []) as DmDisableStatus[];
    const fee = Number((user as any)?.dmSettings?.perMessageFee || 0);
    let dmsEnabled = true;
    let allowNew = true;
    if (disables.includes(DmDisableStatus.ALL)) {
      dmsEnabled = false;
      allowNew = false;
    } else if (disables.includes(DmDisableStatus.NEW_DM)) {
      dmsEnabled = true;
      allowNew = false;
    } else if (disables.includes(DmDisableStatus.ACTIVE_ALL)) {
      dmsEnabled = true;
      allowNew = true;
    }
    return { dmsEnabled, allowNew, fee };
  }, [user]);

  const [dmsEnabled, setDmsEnabled] = useState<boolean>(initial.dmsEnabled);
  const [allowNew, setAllowNew] = useState<boolean>(initial.allowNew);
  const [fee, setFee] = useSurfaceDraft<string>("components/Settings/DMSettingsSection.tsx:fee", String(initial.fee));
  const [dmSubmitting, setDmSubmitting] = useState<boolean>(false);
  const [feeSubmitting, setFeeSubmitting] = useState<boolean>(false);
  const [feeSaved, setFeeSaved] = useState<boolean>(false);
  const { muted: doNotDisturb, disabled: dndDisabled, setMuted: onToggleDnd } = useDmMute();

  // "Who can call me": saved on its own, the DM switches are left alone.
  const savedCalls: WhoCanCall = (user as any)?.dmSettings?.callsFrom === "following" || (user as any)?.dmSettings?.callsFrom === "nobody"
    ? (user as any).dmSettings.callsFrom : "everyone";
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

  const dmKey = useMemo(() => {
    const disables = JSON.stringify(
      ((user as any)?.dmSettings?.disables || []) as DmDisableStatus[]
    );
    const f = String((user as any)?.dmSettings?.perMessageFee ?? 0);
    return `${disables}|${f}`;
  }, [user]);

  useEffect(() => {
    if (dmSubmitting || feeSubmitting) return;
    setDmsEnabled(initial.dmsEnabled);
    setAllowNew(initial.allowNew);
    setFee.initialize(String(initial.fee));
  }, [dmKey, setFee]);

  const optimisticPatch = useCallback(
    (next: { dmsEnabled: boolean; allowNew: boolean; fee: number }) => {
      const disables: DmDisableStatus[] = !next.dmsEnabled
        ? [DmDisableStatus.ALL]
        : !next.allowNew
        ? [DmDisableStatus.NEW_DM]
        : [DmDisableStatus.ACTIVE_ALL];
      patchUser(
        (prev: any) =>
          ({
            dmSettings: {
              ...(prev?.dmSettings || {}),
              address: prev?.walletAddress || prev?.address,
              disables,
              perMessageFee: next.fee,
            },
          } as any)
      ).catch(() => {});
    },
    [patchUser]
  );

  const submit = useCallback(
    async (opts?: {
      desired?: { action: DmAction; status: DmDisableStatus };
      spinner?: "toggle" | "fee";
    }) => {
      const address = (
        ((user as any)?.walletAddress || (user as any)?.address || "") as string
      ).toLowerCase();
      if (!address) {
        toastInfo(t("settings.mustBeSignedIn"));
        return;
      }
      const parsedFee = Number(fee);
      if (!Number.isFinite(parsedFee) || parsedFee < 0) {
        toastInfo(t("settings.feeNonNegative"));
        return;
      }

      const desired =
        opts?.desired ||
        (!dmsEnabled
          ? { action: DmAction.Disable, status: DmDisableStatus.ALL }
          : !allowNew
          ? { action: DmAction.Disable, status: DmDisableStatus.NEW_DM }
          : { action: DmAction.Enable, status: DmDisableStatus.ACTIVE_ALL });

      if (opts?.spinner === "fee") setFeeSubmitting(true);
      else setDmSubmitting(true);
      const prev = {
        disables: ((user as any)?.dmSettings?.disables || []) as DmDisableStatus[],
        fee: Number((user as any)?.dmSettings?.perMessageFee || 0),
      };

      // Derive the optimistic state from `desired`, not from the closure's
      // dmsEnabled/allowNew: the toggles call submit through a setTimeout with
      // the closure from the render before the tap, so those are the
      // pre-toggle values and the cached user showed the old switch position
      // after the panel remounted.
      optimisticPatch({
        dmsEnabled: desired.status !== DmDisableStatus.ALL,
        allowNew: desired.status === DmDisableStatus.ACTIVE_ALL,
        fee: parsedFee,
      });
      try {
        await updateDmUserStatus(address, desired.status, desired.action, parsedFee);
        if (opts?.spinner === "fee") {
          setFeeSubmitting(false);
          setFeeSaved(true);
          setTimeout(() => setFeeSaved(false), 1000);
        }
      } catch (e) {
        patchUser(
          () =>
            ({
              dmSettings: {
                address,
                disables: prev.disables,
                perMessageFee: prev.fee,
              },
            } as any)
        ).catch(() => {});
        toastError(e, t("settings.failedUpdateDmPrefs"));
      } finally {
        if (opts?.spinner === "fee") setFeeSubmitting(false);
        else setDmSubmitting(false);
      }
    },
    [user, dmsEnabled, allowNew, fee, optimisticPatch, patchUser, t]
  );

  const onToggleDmsEnabled = useCallback(
    (val: boolean) => {
      setDmsEnabled(val);
      if (val) {
        setAllowNew(true);
        setTimeout(
          () =>
            submit({
              desired: { action: DmAction.Enable, status: DmDisableStatus.ACTIVE_ALL },
              spinner: "toggle",
            }).catch(() => {}),
          0
        );
      } else {
        setAllowNew(false);
        setTimeout(
          () =>
            submit({
              desired: { action: DmAction.Disable, status: DmDisableStatus.ALL },
              spinner: "toggle",
            }).catch(() => {}),
          0
        );
      }
    },
    [submit]
  );

  const onToggleAllowNew = useCallback(
    (val: boolean) => {
      setAllowNew(val);
      if (val) {
        setDmsEnabled(true);
        setTimeout(
          () =>
            submit({
              desired: { action: DmAction.Enable, status: DmDisableStatus.ACTIVE_ALL },
              spinner: "toggle",
            }).catch(() => {}),
          0
        );
      } else {
        setTimeout(
          () =>
            submit({
              desired: { action: DmAction.Disable, status: DmDisableStatus.NEW_DM },
              spinner: "toggle",
            }).catch(() => {}),
          0
        );
      }
    },
    [submit]
  );

  const onChangeFee = useCallback((t: string) => {
    const cleaned = t.replace(/[^0-9.]/g, "");
    setFee(cleaned);
  }, [setFee]);

  // The typed fee differs from the saved one. Android does not blur the field
  // when the keyboard is closed with Back, so the fee only ever saved on some
  // exits; the draft kept the typed value on screen and it looked saved.
  const feeDirty = Number(fee || 0) !== initial.fee;

  const saveFee = useCallback(() => {
    if (!feeDirty) return;
    Keyboard.dismiss();
    submit({ spinner: "fee" }).catch(() => {});
  }, [feeDirty, submit]);

  return (
    <>
      <Text className="text-theme-neutrals-400 text-sm font-medium mb-2">
        {t("settings.dmSectionTitle")}
      </Text>
      <View className="-mx-4">
        <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
          <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
            <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
              <Icon name="MessageEnvelope" size={20} color="#8B8D90" />
            </View>
            <View className="flex-1">
              <Text className="text-white text-base leading-5 font-medium">{t("settings.dmEnableLabel")}</Text>
              <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                {t("settings.dmEnableDesc")}
              </Text>
            </View>
          </View>
          <CustomSwitch
            value={dmsEnabled}
            onValueChange={onToggleDmsEnabled}
            disabled={dmSubmitting}
          />
        </View>
        <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between ${!dmsEnabled ? "opacity-40" : ""}`}>
          <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
            <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
              <Icon name="UserPlus" size={20} color="#8B8D90" />
            </View>
            <View className="flex-1">
              <Text className="text-white text-base leading-5 font-medium">{t("settings.dmAllowNewLabel")}</Text>
              <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                {dmsEnabled
                  ? t("settings.dmAllowNewDesc")
                  : t("settings.dmAllowNewDisabled")}
              </Text>
            </View>
          </View>
          <CustomSwitch
            value={allowNew}
            onValueChange={onToggleAllowNew}
            disabled={!dmsEnabled || dmSubmitting}
          />
        </View>
        <View className="px-4 py-2">
          {/* Charging per message is a paid feature the App Store build leaves out. */}
          {DIGITAL_PURCHASES_ENABLED && <>
          <View className="flex-row items-center mb-2">
            <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
              <Icon name="Coins" size={20} color="#8B8D90" />
            </View>
            <View className="flex-1">
              <Text className="text-white text-base leading-5 font-medium">{t("settings.dmPerMessageFeeLabel")}</Text>
              <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                {t("settings.dmPerMessageFeeDesc")}
              </Text>
            </View>
          </View>
          <View className="flex-row items-center mt-1 ml-12">
            <TextInput
              value={fee}
              onChangeText={onChangeFee}
              onBlur={saveFee}
              onSubmitEditing={saveFee}
              returnKeyType="done"
              keyboardType="numeric"
              placeholder="0"
              placeholderTextColor="#6b7280"
              className="flex-1 text-white bg-theme-neutrals-900 border border-theme-neutrals-700 rounded-xl px-3.5 h-11 text-sm"
              editable={!dmSubmitting && !feeSubmitting}
            />
            {feeSubmitting ? (
              <View className="ml-3 h-11 items-center justify-center">
                <ActivityIndicator size="small" color="#6b7280" />
              </View>
            ) : feeDirty ? (
              <Pressable
                onPress={saveFee}
                accessibilityRole="button"
                hitSlop={6}
                className="ml-3 h-11 px-4 rounded-xl bg-white items-center justify-center"
              >
                <Text className="text-black text-sm font-semibold">{t("common.save")}</Text>
              </Pressable>
            ) : feeSaved ? (
              <View className="ml-3 h-11 items-center justify-center">
                <Icon name="CircleCheck" size={18} color="#F4F4F5" />
              </View>
            ) : null}
          </View>
          </>}
          {!dmsEnabled && (
            <View className="bg-white/10 border border-white/20 rounded-xl p-2.5 mt-3 ml-12">
              <Text className="text-white/80 text-[11px]">
                {t("settings.dmAllDisabledNote")}
              </Text>
            </View>
          )}
        </View>
        <View className="px-4 py-2" testID="settings-who-can-call">
          <View className={rtl ? "flex-row-reverse items-center" : "flex-row items-center"}>
            <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
              <Icon name="Phone" size={20} color="#8B8D90" />
            </View>
            <View className="flex-1">
              <Text className="text-white text-base leading-5 font-medium">{t("settings.whoCanCall", { defaultValue: "Who can call me" })}</Text>
              <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                {t("settings.whoCanCallDesc", { defaultValue: "Choose who can ring you for voice and video calls" })}
              </Text>
            </View>
          </View>
          <View className={`${rtl ? "flex-row-reverse mr-8" : "flex-row ml-8"} flex-wrap mt-2`} style={{ gap: 6 }} accessibilityRole="radiogroup">
            {(["everyone", "following", "nobody"] as const).map((value) => {
              const on = callsFrom === value;
              const label = value === "everyone" ? t("settings.callsEveryone", { defaultValue: "Everyone" })
                : value === "following" ? t("settings.callsFollowing", { defaultValue: "People I follow" })
                : t("settings.callsNobody", { defaultValue: "Nobody" });
              return (
                <Pressable key={value} onPress={() => void pickCalls(value)} disabled={callsSaving}
                  accessibilityRole="radio" accessibilityState={{ checked: on, disabled: callsSaving }} accessibilityLabel={label}
                  testID={`who-can-call-${value}`} hitSlop={4}>
                  <View style={{ minHeight: 34, paddingHorizontal: 12, borderRadius: 10, justifyContent: "center",
                    borderWidth: 1, borderColor: on ? "hsla(0,0%,100%,0.85)" : "hsla(0,0%,100%,0.16)",
                    backgroundColor: on ? "hsla(0,0%,100%,0.12)" : "transparent" }}>
                    <Text style={{ fontSize: 13, fontWeight: on ? "700" : "500", color: on ? "#F4F4F5" : "#A1A1AA" }}>{label}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
          <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
            <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
              <Icon name="BellOff" size={20} color="#8B8D90" />
            </View>
            <View className="flex-1">
              <Text className="text-white text-base leading-5 font-medium">{t('settings.doNotDisturb')}</Text>
              <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                {t('settings.doNotDisturbDesc')}
              </Text>
            </View>
          </View>
          <CustomSwitch accessibilityLabel={t('settings.doNotDisturb')} disabled={dndDisabled} value={doNotDisturb} onValueChange={onToggleDnd} />
        </View>
      </View>
    </>
  );
};

export default DMSettingsSection;
