import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import { formatCount } from "../../libs/format-count";
import type { FeatureRequest } from "../../hooks/useFeatureRequests";

type Person = { wallet: string; username: string | null };

/**
 * Build page "By person": pick one poster and every tab shows only their
 * prompts. People come from the rows already loaded (Queued and Shipped hold
 * the whole board), most prompts first, with a search box. Mirrors web.
 */
export default function BuildPersonPicker({ visible, rows, onPick, onClose }: {
  visible: boolean;
  rows: FeatureRequest[];
  onPick: (person: Person) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const people = useMemo(() => {
    const byWallet = new Map<string, Person & { count: number }>();
    const seen = new Set<string>();
    for (const row of rows) {
      if (!row?.author_wallet_address || seen.has(row.id)) continue;
      seen.add(row.id);
      const wallet = row.author_wallet_address.toLowerCase();
      const entry = byWallet.get(wallet) ?? { wallet, username: null, count: 0 };
      entry.count += 1;
      if (row.author_username && row.author_username.toLowerCase() !== wallet) entry.username = row.author_username;
      byWallet.set(wallet, entry);
    }
    return [...byWallet.values()].sort((a, b) => b.count - a.count);
  }, [rows]);
  const q = query.trim().replace(/^@/, "").toLowerCase();
  const shown = (q ? people.filter((p) => (p.username || p.wallet).toLowerCase().includes(q)) : people).slice(0, 60);
  const close = () => { setQuery(""); onClose(); };

  return (
    <GlassModal visible={visible} onClose={close} presentation="bottom">
      <View className="p-5" style={{ maxHeight: 520 }}>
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
        <ScrollView keyboardShouldPersistTaps="handled">
          {shown.map((p) => (
            <Pressable
              key={p.wallet}
              onPress={() => { onPick({ wallet: p.wallet, username: p.username }); close(); }}
              accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", paddingVertical: 11, paddingHorizontal: 4, opacity: pressed ? 0.6 : 1 })}
            >
              <Text className="flex-1 text-sm text-theme-neutrals-100" numberOfLines={1}>
                {p.username ? `@${p.username}` : `${p.wallet.slice(0, 6)}…${p.wallet.slice(-4)}`}
              </Text>
              <Text className="text-xs text-theme-neutrals-500">{formatCount(p.count)}</Text>
            </Pressable>
          ))}
          {shown.length === 0 && (
            <Text className="py-3 text-sm text-theme-neutrals-500">{t("features.noPeople", "Nobody found")}</Text>
          )}
        </ScrollView>
      </View>
    </GlassModal>
  );
}
