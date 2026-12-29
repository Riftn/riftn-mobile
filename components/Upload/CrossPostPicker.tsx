import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import SheetRow from "../ui/SheetRow";
import PlatformMark from "../ui/PlatformMark";
import { useKitColors } from "../page/PageKit";
import { selectCrossPostAccount, useSelectedCrossPosts } from "../../libs/crosspost-store";
import { PLATFORM_NAMES, getMultipostStatus } from "../../services/multipost.service";
import { creditsFor } from "../../libs/social-pricing";
import { multipostQueryKey, useMultipostWallet } from "../Settings/MultiPostPanel";

import { formatCount } from '../../libs/format-count';
function useCrossPostAccounts() {
  const wallet = useMultipostWallet();
  const status = useQuery({
    queryKey: multipostQueryKey(wallet),
    queryFn: () => getMultipostStatus(wallet),
    enabled: !!wallet,
    staleTime: 60_000,
  });
  const hidden = !wallet;
  const accounts = status.isError ? [] : (status.data?.accounts ?? []).filter((a) => !a.pending);
  const selected = useSelectedCrossPosts(wallet, status.isError ? undefined : status.data?.accounts);
  return { hidden, wallet, accounts, selected, failed: status.isError, credits: status.data?.credits ?? 0 };
}

export function useCrossPostDestinations() {
  return useCrossPostAccounts().selected;
}

/** The multi-posting row in the composer's options: opens the account list, or the setup when there is none yet. */
export const CrossPostRow: React.FC<{ onToggle: () => void; onManage: () => void }> = ({ onToggle, onManage }) => {
  const { t } = useTranslation();
  const { hidden, accounts, selected, failed } = useCrossPostAccounts();
  if (hidden) return null;
  const count = accounts.filter((a) => selected.includes(a.id)).length;
  return (
    <SheetRow
      icon="Share2"
      label={t("multiPost.title")}
      hint={failed ? t("multiPost.loadFailed") : undefined}
      end={count > 0 ? formatCount(count) : undefined}
      onPress={accounts.length ? onToggle : onManage}
    />
  );
};

const CrossPostPicker: React.FC<{ onManage: () => void }> = ({ onManage }) => {
  const { t } = useTranslation();
  const kit = useKitColors();
  const { hidden, wallet, accounts, selected, credits } = useCrossPostAccounts();

  if (hidden || !accounts.length) return null;
  const active = accounts.filter((a) => selected.includes(a.id)).reduce((sum, a) => sum + creditsFor(a.platform), 0);

  return (
    <View className="mt-3">
      <View className="flex-row items-center justify-between mb-2">
        <Text className="text-theme-neutrals-400 text-xs">{t("multiPost.alsoPostTo")}</Text>
        {active > 0 && (
          <Text className="text-theme-neutrals-400 text-xs">
            {t("multiPost.creditsUsed", { count: active, balance: credits })}
          </Text>
        )}
      </View>
      <View className="flex-row flex-wrap gap-1.5">
        {accounts.map((a) => {
          const on = selected.includes(a.id);
          return (
            <TouchableOpacity
              key={a.id}
              onPress={() => selectCrossPostAccount(wallet, a.id, !on)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              className="flex-row items-center gap-1.5 px-2.5 py-1 rounded-lg"
              style={{
                borderWidth: 1,
                borderColor: on ? kit.activeBg : kit.hairline,
                backgroundColor: on ? kit.activeBg : "transparent",
              }}
            >
              <PlatformMark platform={a.platform} size={12} color={on ? kit.activeInk : "#A1A1AA"} />
              <Text className="text-theme-neutrals-400 text-xs" style={on ? { color: kit.activeInk } : undefined}>
                {a.username || PLATFORM_NAMES[a.platform]}
              </Text>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity
          onPress={onManage}
          accessibilityRole="button"
          className="px-1.5 py-1"
          hitSlop={8}
        >
          <Text className="text-white/80 text-xs font-medium">{t("multiPost.manage")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

export default CrossPostPicker;
