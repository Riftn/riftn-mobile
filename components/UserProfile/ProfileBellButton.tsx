/**
 * The bell beside Following on a profile: every post and live, lives only
 * (what a follow has always meant), or nothing. Only you see your bell.
 * Port of web's ProfileBellButton.
 */
import React, { useState } from "react";
import { Pressable, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { useThemeRootStyle } from "../../context/ThemeContext";
import { toastError, toastSuccess } from "../../libs/toast";
import { getCreatorBell, setCreatorBell, type CreatorBell } from "../../services/user.service";

const ICONS = { all: "BellRing", live: "Bell", off: "BellOff" } as const;

interface Props {
  address: string;
  name?: string;
  /** The header's round icon-button style and glass layers, so it matches Message. */
  style: StyleProp<ViewStyle>;
  layers?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}

export default function ProfileBellButton({ address, name, style, layers, contentStyle }: Props) {
  const { t } = useTranslation();
  const rootStyle = useThemeRootStyle();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const key = ["creator-bell", address.toLowerCase()];
  const { data, isLoadingError } = useQuery({ queryKey: key, queryFn: () => getCreatorBell(address), staleTime: 60_000, retry: false });
  const bell: CreatorBell = data ?? "live";

  const save = useMutation({
    mutationFn: (mode: CreatorBell) => setCreatorBell(address, mode),
    onMutate: (mode) => {
      const before = queryClient.getQueryData<CreatorBell | null>(key);
      queryClient.setQueryData(key, mode);
      return { before };
    },
    onError: (_err, _mode, ctx) => {
      queryClient.setQueryData(key, ctx?.before ?? null);
      toastError(t("profile.bell.failed"));
    },
    onSuccess: (mode) => {
      const who = name || t("copy.c48cabf53e9c", { defaultValue: "this creator" });
      toastSuccess(t(mode === "all" ? "profile.bell.allToast" : mode === "live" ? "profile.bell.liveToast" : "profile.bell.offToast", { name: who }));
    },
  });

  // Until the server knows bells, show nothing rather than a bell that can't save.
  if (isLoadingError) return null;

  const options: { mode: CreatorBell; label: string }[] = [
    { mode: "all", label: t("profile.bell.all") },
    { mode: "live", label: t("profile.bell.live") },
    { mode: "off", label: t("profile.bell.off") },
  ];

  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={t("profile.bell.label")}
        testID="profile-bell"
        style={style}
      >
        {layers}
        <View style={contentStyle}>
          <Icon name={ICONS[bell]} size={16} color="#fff" />
        </View>
      </TouchableOpacity>
      <GlassModal visible={open} onClose={() => setOpen(false)} presentation="bottom">
        <View style={[{ paddingHorizontal: 16, paddingBottom: 28, gap: 12 }, rootStyle]}>
          <View style={{ alignItems: "center", paddingTop: 12 }}>
            <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.2)" }} />
          </View>
          {/* Inline white follows light themes; the class stays white on Android's light sheet. */}
          <Text className="text-lg font-semibold" style={{ color: "#fff" }}>{t("profile.bell.label")}</Text>
          <View style={{ gap: 8 }} accessibilityRole="radiogroup">
            {options.map(({ mode, label }) => {
              const on = mode === bell;
              return (
                <Pressable
                  key={mode}
                  onPress={() => {
                    setOpen(false);
                    if (!on) save.mutate(mode);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  className={on ? "border border-white/25" : "border border-white/10"}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 14,
                    borderRadius: 12,
                    backgroundColor: on ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.05)",
                  }}
                >
                  <Icon name={ICONS[mode]} size={18} color="#fff" />
                  <Text className="font-medium" style={{ flex: 1, color: "#fff" }} numberOfLines={1}>{label}</Text>
                  <View style={{ width: 20, alignItems: "center" }}>{on && <Icon name="Check" size={18} color="#fff" />}</View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </GlassModal>
    </>
  );
}
