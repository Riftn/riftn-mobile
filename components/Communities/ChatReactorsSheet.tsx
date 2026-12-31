/**
 * Who reacted to a group chat message. Opened by holding a reaction pill under
 * the message; lists every emoji with the people behind it.
 */
import DraggableSheet, { SheetScrollView } from "../ui/DraggableSheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import { InlineEmoji } from "../common/EmojiText";
import { getAvatarUrl } from "../../libs/misc";
import { getAccountSummaries, type AccountSummary } from "../../services/user.service";
import { PersonName } from "../common/PersonName";
import { personName } from "../../libs/person-name";
import SheetModal from "../ui/SheetModal";
import { DrawerSurface } from "../ui/SheetGlass";

export function ChatReactorsSheet({
  reactions,
  focusEmoji,
  onClose,
  onOpenProfile,
}: {
  /** The message's reactions, or null when the sheet is shut. */
  reactions: Record<string, string[]> | null;
  /** The pill that was held; its row is listed first. */
  focusEmoji?: string | null;
  onClose: () => void;
  onOpenProfile?: (identifier: string) => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [profiles, setProfiles] = useState<Record<string, AccountSummary>>({});

  const entries = useMemo(() => {
    const list = Object.entries(reactions || {}).filter(([, who]) => who?.length > 0);
    return list.sort(([a], [b]) => (a === focusEmoji ? -1 : b === focusEmoji ? 1 : 0));
  }, [reactions, focusEmoji]);

  useEffect(() => {
    if (!reactions) return;
    const addresses = [...new Set(entries.flatMap(([, who]) => who.map((a) => a.toLowerCase())))]
      .filter((a) => !profiles[a]);
    if (!addresses.length) return;
    let cancelled = false;
    getAccountSummaries(addresses)
      .then((rows) => {
        if (cancelled) return;
        setProfiles((prev) => {
          const next = { ...prev };
          rows.forEach((row) => { if (row?.address) next[row.address.toLowerCase()] = row; });
          return next;
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
    // profiles is read only to skip addresses already known.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reactions, entries]);

  return (
    <SheetModal visible={!!reactions} onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Fills sit on plain Views: a filled Pressable gets the theme's see-through
          control material, which left this sheet with no background. */}
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t("common.close", { defaultValue: "Close" })} />
        <DraggableSheet onPullClose={onClose} style={[styles.sheet, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
          <DrawerSurface />
          <View style={styles.handle} />
          <Text style={styles.title}>{t("communities.chatPanel.reactions", { defaultValue: "Reactions" })}</Text>
          <SheetScrollView style={{ maxHeight: 420 }}>
            {entries.map(([emoji, who]) => (
              <View key={emoji} style={styles.group}>
                <View style={styles.groupHead}>
                  <InlineEmoji value={emoji} size={16} />
                  <Text style={styles.count}>{who.length}</Text>
                </View>
                {who.map((address) => {
                  const p = profiles[address.toLowerCase()];
                  return (
                    <Pressable
                      key={address}
                      style={styles.person}
                      onPress={() => { onClose(); onOpenProfile?.(p?.username || address); }}
                      accessibilityRole="button"
                    >
                      <Avatar uri={getAvatarUrl(p?.avatarImageUrl || "")} size={32} name={personName(p, "")} />
                      <View style={{ marginLeft: 10, flex: 1 }}>
                        <Text style={styles.name} numberOfLines={1}><PersonName address={address} person={p} /></Text>
                        {!!p?.username && <Text style={styles.handleText} numberOfLines={1}>@{p.username}</Text>}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </SheetScrollView>
        </DraggableSheet>
      </View>
      </GestureHandlerRootView>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  sheet: { overflow: "hidden", borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 10 },
  handle: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.2)", marginBottom: 12 },
  title: { color: "#FFFFFF", fontSize: 18, fontWeight: "700", marginBottom: 8 },
  group: { marginBottom: 10 },
  groupHead: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6 },
  count: { color: "#A1A1AA", fontSize: 13 },
  person: { flexDirection: "row", alignItems: "center", paddingVertical: 6 },
  name: { color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  handleText: { color: "#A1A1AA", fontSize: 12 },
});
