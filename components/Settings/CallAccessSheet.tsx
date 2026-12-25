import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useUser, type User } from "../../context/AuthContext";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { getAvatarUrl } from "../../libs/misc";
import { personName } from "../../libs/person-name";
import { RTL_ALIGN, useRtlRows } from "../../libs/rtl-rows";
import { toastError } from "../../libs/toast";
import { changeCallList, getCallList, type FreeAccessUser, type WhoCanCall } from "../../services/dm/dm.api";
import { usersSearch } from "../../services/user.service";
import PersonAvatar from "../common/PersonAvatar";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import PrimaryButton from "../ui/PrimaryButton";
import ChoiceDot from "./ChoiceDot";

/** Who may ring you, and the people on your own list. */
export default function CallAccessSheet({ visible, onClose, value, onPick }: {
  visible: boolean;
  onClose: () => void;
  value: WhoCanCall;
  onPick: (value: WhoCanCall) => void;
}) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const user = useUser();
  const owner = (user?.address || user?.walletAddress || "").toLowerCase();
  const list = useQuery({
    queryKey: ["call-list", owner],
    queryFn: getCallList,
    enabled: visible && Boolean(owner) && value === "chosen",
  });
  const options: { value: WhoCanCall; label: string; help: string }[] = [
    { value: "everyone", label: t("settings.callsEveryone", { defaultValue: "Everyone" }), help: t("settings.callsEveryoneHelp", { defaultValue: "Anyone can call you" }) },
    { value: "following", label: t("settings.callsFollowing", { defaultValue: "People I follow" }), help: t("settings.callsFollowingHelp", { defaultValue: "Only people you follow can call you" }) },
    { value: "chosen", label: t("callList.chosen"), help: list.data?.length ? t("callList.total", { total: list.data.length }) : t("callList.chosenHelp") },
    { value: "nobody", label: t("settings.callsNobody", { defaultValue: "Nobody" }), help: t("settings.callsNobodyHelp", { defaultValue: "Nobody can call you" }) },
  ];
  const row = rtl ? styles.rowRtl : styles.row;

  return (
    <GlassModal scrollable visible={visible} onClose={onClose} presentation="bottom" maxHeight="88%">
      <View style={styles.body}>
        <View style={[row, styles.head]}>
          <Text style={[styles.title, rtl && RTL_ALIGN]} accessibilityRole="header">{t("settings.whoCanCall", { defaultValue: "Who can call me" })}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("common.close", "Close")}>
            <Icon name="X" size={20} />
          </Pressable>
        </View>
        <View accessibilityRole="radiogroup">
          {options.map((option, i) => (
            <Pressable key={option.value} onPress={() => onPick(option.value)} accessibilityRole="radio"
              accessibilityState={{ checked: option.value === value }} accessibilityLabel={`${option.label}. ${option.help}`} testID={`who-can-call-${option.value}`}>
              <View style={[row, styles.line, i > 0 && styles.hairline]}>
                <View style={styles.words}>
                  <Text style={[styles.name, rtl && RTL_ALIGN]}>{option.label}</Text>
                  <Text style={[styles.help, rtl && RTL_ALIGN]}>{option.help}</Text>
                </View>
                <ChoiceDot on={option.value === value} />
              </View>
            </Pressable>
          ))}
        </View>
        {value === "chosen" ? <CallList onLeave={onClose} owner={owner} list={list.data} loading={list.isLoading} failed={list.isError} retry={() => void list.refetch()} /> : null}
      </View>
    </GlassModal>
  );
}

function CallList({ onLeave, owner, list, loading, failed, retry }: {
  onLeave: () => void;
  owner: string;
  list?: FreeAccessUser[];
  loading: boolean;
  failed: boolean;
  retry: () => void;
}) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const term = search.trim().replace(/^@/, "").toLowerCase();
  const settled = useDebouncedValue(term, 250);
  const searching = term.length > 0;
  const ready = settled === term && term.length >= 2;
  const matches = useQuery({
    queryKey: ["call-list-search", owner, settled],
    queryFn: async () => {
      const response = await usersSearch(settled);
      const found = response?.data?.result ?? (response as typeof response & { result?: User[] })?.result;
      if (!Array.isArray(found)) throw new Error("Could not search people");
      return found.flatMap((person): FreeAccessUser[] => {
        const address = person.address || person.walletAddress;
        return !address || address.toLowerCase() === owner ? [] : [{ address, username: person.username, displayName: person.displayName, avatarImageUrl: person.avatarImageUrl }];
      });
    },
    enabled: ready,
  });
  const change = useMutation({
    mutationFn: async ({ person, add }: { person: FreeAccessUser; add: boolean }) => {
      const key = ["call-list", owner];
      await changeCallList(person.address, add);
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      queryClient.setQueryData<FreeAccessUser[]>(key, before => {
        const rest = (before ?? []).filter(item => item.address.toLowerCase() !== person.address.toLowerCase());
        return add ? [person, ...rest] : rest;
      });
    },
    onError: error => toastError(error, t("callList.failed")),
  });

  const chosen = new Set((list ?? []).map(person => person.address.toLowerCase()));
  const people = searching ? (ready ? matches.data ?? [] : []) : list ?? [];
  const waiting = loading || (searching && term.length >= 2 && (!ready || matches.isLoading));
  const broken = failed || (ready && matches.isError);
  const row = rtl ? styles.rowRtl : styles.row;

  return (
    <View style={styles.list}>
      <Text style={[styles.section, rtl && RTL_ALIGN]}>{t("callList.heading")}</Text>
      <View style={[row, styles.search]}>
        <Icon name="Search" size={18} color="#8B8D90" />
        <TextInput
          style={[styles.input, rtl && RTL_ALIGN]}
          value={search}
          onChangeText={setSearch}
          placeholder={t("callList.search")}
          placeholderTextColor="#8B8D90"
          accessibilityLabel={t("callList.search")}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {search ? (
          <Pressable onPress={() => setSearch("")} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("sidebar.clearSearch")}>
            <Icon name="X" size={16} color="#8B8D90" />
          </Pressable>
        ) : null}
      </View>
      {waiting ? (
        <View style={styles.note}><ActivityIndicator color="#A1A1AA" /></View>
      ) : broken ? (
        <View style={styles.note}>
          <Text style={styles.help}>{t("common.failedToLoad", "Failed to load")}</Text>
          <PrimaryButton neutral title={t("common.retry", "Retry")} onPress={() => { if (failed) retry(); else void matches.refetch(); }} />
        </View>
      ) : people.length === 0 ? (
        <View style={styles.note}>
          <Text style={[styles.help, styles.centre]} accessibilityLiveRegion="polite">
            {!searching ? t("callList.empty")
              : term.length < 2 ? t("settings.freeDmSearchMin", "Enter at least two characters.")
                : t("settings.freeDmNoMatches", "No matching users.")}
          </Text>
        </View>
      ) : people.map((person, i) => {
        const name = personName(person);
        const on = chosen.has(person.address.toLowerCase());
        const busy = change.isPending && change.variables?.person.address === person.address;
        return (
          <View key={person.address.toLowerCase()} style={[row, styles.person, i > 0 && styles.hairline]}>
            <PersonAvatar person={person} onLeave={onLeave} uri={getAvatarUrl(person.avatarImageUrl)} size={36} name={name} />
            <View style={styles.words}>
              <Text style={[styles.name, rtl && RTL_ALIGN]} numberOfLines={1}>{name}</Text>
              {person.username ? <Text style={[styles.help, rtl && RTL_ALIGN]} numberOfLines={1}>@{person.username}</Text> : null}
            </View>
            {busy ? <View style={styles.end}><ActivityIndicator size="small" color="#A1A1AA" /></View> : on ? (
              <Pressable onPress={() => change.mutate({ person, add: false })} disabled={change.isPending}
                accessibilityRole="button" accessibilityLabel={t("callList.remove", { name })}>
                <View style={styles.end}><Icon name="X" size={18} color="#A1A1AA" /></View>
              </Pressable>
            ) : (
              <PrimaryButton neutral size="sm" title={t("callList.add")} disabled={change.isPending} onPress={() => change.mutate({ person, add: true })} />
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  rowRtl: { flexDirection: "row-reverse", alignItems: "center", gap: 12 },
  head: { paddingBottom: 4 },
  title: { flex: 1, color: "#FFFFFF", fontSize: 17, fontWeight: "700" },
  line: { minHeight: 60, paddingVertical: 8 },
  hairline: { borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)" },
  words: { flex: 1, minWidth: 0 },
  name: { color: "#FFFFFF", fontSize: 15, fontWeight: "500" },
  help: { color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
  centre: { textAlign: "center" },
  list: { paddingTop: 16 },
  section: { color: "#A1A1AA", fontSize: 13, fontWeight: "500", marginBottom: 8 },
  search: { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.07)", gap: 8 },
  input: { flex: 1, minHeight: 44, color: "#FFFFFF", fontSize: 15 },
  note: { alignItems: "center", gap: 12, paddingVertical: 24, paddingHorizontal: 12 },
  person: { minHeight: 60 },
  end: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
