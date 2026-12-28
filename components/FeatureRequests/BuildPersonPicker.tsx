import React, { useState } from "react";
import LoadErrorState from "../ui/LoadErrorState";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import { useOnOpen } from "../../hooks/useOnOpen";
import { formatCount } from "../../libs/format-count";
import { useFeatureRequestPeople } from "../../hooks/useFeatureRequests";
import { PersonName } from "../common/PersonName";
import SkeletonBlock from "../Feed/SkeletonBlock";

const ROW = { flexDirection: "row", alignItems: "center", minHeight: 44 } as const;
/** Name widths of the rows that are still on their way. */
const WAITING = [112, 84, 128, 96, 116, 72, 104, 88] as const;

type Person = { wallet: string; username: string | null };

export default function BuildPersonPicker({ visible, onPick, onClose }: {
  visible: boolean;
  onPick: (person: Person) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const { data: people = [], isLoading, isLoadingError, refetch } = useFeatureRequestPeople();
  const q = query.trim().replace(/^@/, "").toLowerCase();
  const shown = q
    ? people.filter((p) => p.username?.toLowerCase().includes(q) || p.wallet.includes(q))
    : people;
  useOnOpen(visible, () => setQuery(""));

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent maxHeight="80%" panelHeight="80%">
      <View className="flex-1 px-5 pt-5">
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
          style={{ height: 40, flexShrink: 0, borderRadius: 12, paddingHorizontal: 12, color: "#FFFFFF", backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", marginBottom: 8 }}
        />
        <FlatList
          renderScrollComponent={(props) => <SheetScrollView {...props} />}
          keyboardShouldPersistTaps="handled"
          data={shown}
          keyExtractor={(p) => p.wallet}
          renderItem={({ item: p }) => (
            <Pressable
              onPress={() => { onPick({ wallet: p.wallet, username: p.username }); onClose(); }}
              accessibilityRole="button"
              style={({ pressed }) => ({ ...ROW, opacity: pressed ? 0.6 : 1 })}
            >
              <Text className="flex-1 text-sm text-theme-neutrals-100" numberOfLines={1}>
                <PersonName address={p.wallet} person={p} handle />
              </Text>
              <Text className="text-xs text-theme-neutrals-500">{formatCount(p.count)}</Text>
            </Pressable>
          )}
          ListEmptyComponent={isLoading ? (
            <View accessibilityRole="progressbar" accessibilityLabel={t("common.loading", "Loading")}>
              {WAITING.map((width, index) => (
                <View key={index} style={ROW}>
                  <SkeletonBlock style={{ width, height: 14 }} />
                  <SkeletonBlock style={{ width: 24, height: 12, marginLeft: "auto" }} />
                </View>
              ))}
            </View>
          ) : isLoadingError ? (
            <LoadErrorState compact onRetry={refetch} />
          ) : (
            <Text className="py-3 text-sm text-theme-neutrals-500">{t("features.noPeople", "Nobody found")}</Text>
          )}
        />
      </View>
    </GlassModal>
  );
}
