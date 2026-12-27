/**
 * "Invite friends" on the Jackpot screen: pick up to ten people who follow you
 * and whom you follow back; each gets a bell + push that opens the Jackpot.
 * Same as web src/components/app/jackpot/JackpotInvite.tsx.
 */
import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import Icon from "../ui/Icon";
import { KitButton, PageSection } from "../page/PageKit";
import { storedAvatarSources } from "../../libs/misc";
import { personName } from "../../libs/person-name";
import { toastError, toastSuccess } from "../../libs/toast";
import { useInviteToJackpot, useJackpotFriends } from "../../libs/jackpot";

const GOLD = "#F5C86B";

export function JackpotInvite({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const tx = (key: string, opts?: Record<string, unknown>) => t(`jackpotPage.${key}`, opts ?? {}) as string;
  const friends = useJackpotFriends(true);
  const invite = useInviteToJackpot();
  const [picked, setPicked] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const left = friends.data?.invitesLeft ?? 10;
  const max = friends.data?.max ?? 10;
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = friends.data?.people ?? [];
    return q ? all.filter((p) => `${p.username ?? ""} ${p.displayName ?? ""}`.toLowerCase().includes(q)) : all;
  }, [friends.data, query]);

  const toggle = (address: string) => {
    if (picked.includes(address)) return setPicked(picked.filter((a) => a !== address));
    if (picked.length >= left) return toastError(left ? tx("inviteMax", { n: left }) : tx("inviteUsedUp"));
    setPicked([...picked, address]);
  };

  const send = () =>
    invite.mutate(picked, {
      onSuccess: () => { toastSuccess(tx("inviteSent")); setPicked([]); onClose(); },
      onError: (err: any) => toastError(err?.message || tx("inviteFailed")),
    });

  return (
    <PageSection title={tx("inviteTitle")}>
      <Text className="text-theme-neutrals-300" style={styles.body}>{tx("inviteBody")}</Text>
      <Text className="text-theme-neutrals-400" style={styles.left}>{tx("inviteLeft", { n: Math.max(0, left - picked.length), max })}</Text>
      {(friends.data?.people.length ?? 0) > 8 ? (
        <View style={styles.search}>
          <Icon name="Search" size={16} color="rgba(255,255,255,0.72)" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={tx("search")}
            placeholderTextColor="rgba(255,255,255,0.5)"
            className="text-theme-neutrals-100"
            style={styles.searchInput}
            autoCorrect={false}
            autoCapitalize="none"
          />
        </View>
      ) : null}
      {friends.isError ? <Text className="text-theme-neutrals-400" style={styles.body}>{tx("inviteFailed")}</Text> : null}
      {friends.data && !friends.data.people.length ? <Text className="text-theme-neutrals-400" style={[styles.body, { paddingVertical: 12 }]}>{tx("inviteNone")}</Text> : null}
      {list.map((p) => {
        const locked = p.entered || p.invited;
        const on = picked.includes(p.address);
        const name = personName(p);
        return (
          <Pressable
            key={p.address}
            disabled={locked}
            onPress={() => toggle(p.address)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled: locked }}
            style={[styles.row, locked && { opacity: 0.55 }]}
          >
            <Avatar {...storedAvatarSources(p.avatar, p.address, 36)} size={36} radius={18} name={name.replace("@", "")} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} className="text-theme-neutrals-100" style={{ fontSize: 14, fontWeight: "600" }}>{name}</Text>
              {p.username ? <Text numberOfLines={1} className="text-theme-neutrals-400" style={{ fontSize: 12 }}>@{p.username}</Text> : null}
            </View>
            {locked ? (
              <Text className="text-theme-neutrals-400" style={{ fontSize: 12, fontWeight: "600" }}>{p.entered ? tx("inviteAlreadyIn") : tx("inviteAsked")}</Text>
            ) : (
              <View style={[styles.box, on ? { backgroundColor: GOLD, borderColor: GOLD } : null]}>
                {on ? <Icon name="Check" size={15} color="#1A1206" /> : null}
              </View>
            )}
          </Pressable>
        );
      })}
      <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
        <KitButton variant="quiet" label={tx("cancel")} onPress={onClose} style={{ flex: 1 }} />
        <KitButton
          label={invite.isPending ? tx("inviteSending") : picked.length ? `${tx("inviteSend")} · ${picked.length}` : tx("inviteSend")}
          disabled={!picked.length || invite.isPending}
          onPress={send}
          style={{ flex: 1 }}
        />
      </View>
    </PageSection>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 14, lineHeight: 20 },
  left: { fontSize: 12, fontWeight: "600", marginTop: 4, marginBottom: 6 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 10, paddingHorizontal: 12, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", marginVertical: 6 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, minHeight: 52 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.35)", alignItems: "center", justifyContent: "center" },
});
