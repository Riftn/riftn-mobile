import React, { useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import { formatCount } from "../../libs/format-count";
import { useFeatureRequestPeople } from "../../hooks/useFeatureRequests";
import { personHandle, someone } from "../../libs/person-name";
import PageContentSkeleton from "../common/PageContentSkeleton";

type Person = { wallet: string; username: string | null };

export default function BuildPersonPicker({ visible, onPick, onClose }: {
  visible: boolean;
  onPick: (person: Person) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const { data: people = [], isLoading, isError, refetch } = useFeatureRequestPeople();
  const q = query.trim().replace(/^@/, "").toLowerCase();
  const shown = q
    ? people.filter((p) => p.username?.toLowerCase().includes(q) || p.wallet.includes(q))
    : people;
  const close = () => { setQuery(""); onClose(); };

  return (
    <GlassModal visible={visible} onClose={close} presentation="bottom" dragFromContent>
      <View className="p-5" style={{ maxHeight: 520, flexShrink: 1 }}>
        <Text className="mb-3 text-base font-semibold text-theme-neutrals-100" accessibilityRole="header">
          {t("features.byPerson", "By person")}
        </Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t("features.findPerson", "Find a person…")}
          placeholderTextColor="#71717A"
          accessibilityLabel={t("features.findPerson", "Find a person…")}
          autoCapitalize="none"
          autoCorrect={false}
          style={{ height: 40, borderRadius: 12, paddingHorizontal: 12, color: "#FFFFFF", backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", marginBottom: 8 }}
        />
        <FlatList
          renderScrollComponent={(props) => <SheetScrollView {...props} />}
          keyboardShouldPersistTaps="handled"
          data={shown}
          keyExtractor={(p) => p.wallet}
          renderItem={({ item: p }) => (
            <Pressable
              onPress={() => { onPick({ wallet: p.wallet, username: p.username }); close(); }}
              accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", paddingVertical: 11, paddingHorizontal: 4, opacity: pressed ? 0.6 : 1 })}
            >
              <Text className="flex-1 text-sm text-theme-neutrals-100" numberOfLines={1}>
                {personHandle(p, someone())}
              </Text>
              <Text className="text-xs text-theme-neutrals-500">{formatCount(p.count)}</Text>
            </Pressable>
          )}
          ListEmptyComponent={isLoading ? (
            <PageContentSkeleton section count={4} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
          ) : isError ? (
            <Pressable accessibilityRole="button" onPress={() => void refetch()}>
              <Text className="py-3 text-sm text-theme-neutrals-100">{t("features.loadFailed")} · {t("common.retry")}</Text>
            </Pressable>
          ) : (
            <Text className="py-3 text-sm text-theme-neutrals-500">{t("features.noPeople", "Nobody found")}</Text>
          )}
        />
      </View>
    </GlassModal>
  );
}
