/**
 * The Lists tab of My Network: your own lists of people you follow (the same
 * lists web keeps, which also filter the Following feed). Tap a list to see
 * who is in it; ⋮ renames, moves or deletes it.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, TouchableOpacity, TextInput, FlatList, Keyboard } from "react-native";
import { useFlatStyles } from "../page/openPage";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import ThemePanel from "../ui/ThemePanel";
import { DeHubLoader } from "../DeHubLoader";
import LoadErrorState from "../ui/LoadErrorState";
import { FIELD_TEXT } from "../../theme/inputs";
import { formatCount } from "../../libs/format-count";
import { getFollowList, type FollowListItem } from "../../services/user.service";
import { FAVORITES_GROUP_ID, MAX_GROUPS, MAX_GROUP_NAME, type FollowGroup } from "../../libs/follow-groups";
import Avatar from "../common/Avatar";
import UserBadge from "../common/UserBadge";
import { PremiumMark } from "../Premium/PremiumMark";
import { getAvatarUrl } from "../../libs/misc";
import { useKitColors } from "../page/PageKit";
import ListBroadcastSheet from "./ListBroadcastSheet";
import type { BroadcastKind } from "../../libs/list-broadcast";

const MUTED = "#A1A1AA";
const DANGER = "#EF4444";
const ONLY_CHUNK = 100;

export type NetworkSort = "recent" | "oldest" | "joined" | "az" | "za";

const nameOf = (item: FollowListItem) =>
  (item.user.displayName || item.user.username || item.user.address).toLowerCase();

function sortLocally(items: FollowListItem[], sort: NetworkSort): FollowListItem[] {
  const out = [...items];
  const time = (v?: string) => (v ? new Date(v).getTime() || 0 : 0);
  switch (sort) {
    case "oldest":
      return out.sort((a, b) => time(a.followedAt) - time(b.followedAt));
    case "joined":
      return out.sort((a, b) => time(b.user.createdAt) - time(a.user.createdAt));
    case "az":
      return out.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    case "za":
      return out.sort((a, b) => nameOf(b).localeCompare(nameOf(a)));
    default:
      return out.sort((a, b) => time(b.followedAt) - time(a.followedAt));
  }
}

interface Props {
  viewerAddress: string;
  groups: FollowGroup[];
  sort: NetworkSort;
  onCreate: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, step: -1 | 1) => void;
  /** Open list, so the row menu can offer "Remove from <list>". */
  onOpenList: (group: FollowGroup | null) => void;
  onMembersLoaded: (items: FollowListItem[]) => void;
  renderPerson: (item: FollowListItem) => React.ReactElement;
  ItemSeparatorComponent: React.ComponentType<any>;
  /** Rows the screen removed (blocked) since the list loaded. */
  hidden: Set<string>;
  /** Select and act: put picked people on another list, or take them off this one. */
  onAddMembers: (id: string, addresses: string[]) => void;
  onRemoveMembers: (id: string, addresses: string[]) => void;
  onToast?: (message: string) => void;
}

export default function NetworkLists({
  viewerAddress,
  groups,
  sort,
  onCreate,
  onRename,
  onDelete,
  onMove,
  onOpenList,
  onMembersLoaded,
  renderPerson,
  ItemSeparatorComponent,
  hidden,
  onAddMembers,
  onRemoveMembers,
  onToast,
}: Props) {
  const { t } = useTranslation();
  const { tile } = useFlatStyles();
  const kit = useKitColors();
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [broadcast, setBroadcast] = useState<{ kind: BroadcastKind; recipients: string[]; audience: string } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [members, setMembers] = useState<FollowListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState("");
  const [optionsFor, setOptionsFor] = useState<FollowGroup | null>(null);
  const [optionsView, setOptionsView] = useState<"menu" | "delete">("menu");
  const [rename, setRename] = useState("");

  const open = groups.find((g) => g.id === openId) || null;
  const labelOf = useCallback(
    (g: FollowGroup) => (g.id === FAVORITES_GROUP_ID ? t("network.favorites") : g.name),
    [t],
  );

  useEffect(() => { onOpenList(open); }, [open, onOpenList]);
  useEffect(() => { setSelectMode(false); setSelected([]); }, [openId]);

  // A list that was deleted elsewhere closes itself.
  useEffect(() => {
    if (openId && !open) setOpenId(null);
  }, [openId, open]);

  const memberKey = open ? open.members.join(",") : "";
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const addresses = open.members;
    if (!addresses.length) {
      setMembers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(false);
    (async () => {
      try {
        const all: FollowListItem[] = [];
        for (let i = 0; i < addresses.length; i += ONLY_CHUNK) {
          const chunk = addresses.slice(i, i + ONLY_CHUNK);
          const res = await getFollowList({
            address: viewerAddress,
            type: "following",
            page: 1,
            limit: chunk.length,
            only: chunk,
          });
          all.push(...(res.result?.items || []));
        }
        if (cancelled) return;
        setMembers(all);
        onMembersLoaded(all);
      } catch (e) {
        console.warn("[NetworkLists] members failed:", e);
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // memberKey covers adds and removals inside the open list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, memberKey, viewerAddress, reloadKey]);

  const shown = useMemo(() => {
    const inList = new Set(open?.members || []);
    const q = search.trim().toLowerCase();
    const rows = members.filter((m) => {
      const key = m.user.address.toLowerCase();
      if (!inList.has(key) || hidden.has(key)) return false;
      if (!q) return true;
      return (
        (m.user.displayName || "").toLowerCase().includes(q) ||
        (m.user.username || "").toLowerCase().includes(q)
      );
    });
    return sortLocally(rows, sort);
  }, [members, open, search, sort, hidden]);

  const create = () => {
    const clean = newName.trim();
    if (!clean) return;
    onCreate(clean);
    setNewName("");
    Keyboard.dismiss();
  };

  const openOptions = (group: FollowGroup) => {
    setOptionsFor(group);
    setOptionsView("menu");
    setRename(group.id === FAVORITES_GROUP_ID ? "" : group.name);
  };

  const closeOptions = () => setOptionsFor(null);
  const optionsIndex = optionsFor ? groups.findIndex((g) => g.id === optionsFor.id) : -1;

  const toggleSelected = useCallback((address: string) => {
    const key = address.toLowerCase();
    setSelected((prev) => (prev.includes(key) ? prev.filter((a) => a !== key) : [...prev, key]));
  }, []);

  const renderMember = useCallback(({ item }: { item: FollowListItem }) => {
    if (!selectMode) return renderPerson(item);
    const key = item.user.address.toLowerCase();
    const on = selected.includes(key);
    const name = item.user.displayName || item.user.username || item.user.address;
    return (
      <TouchableOpacity
        onPress={() => toggleSelected(key)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        accessibilityLabel={name}
        className="flex-row items-center px-4 py-2.5"
        style={{ gap: 12, backgroundColor: on ? "rgba(255,255,255,0.07)" : undefined }}
      >
        <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 1, alignItems: "center", justifyContent: "center", borderColor: on ? kit.activeBg : "rgba(255,255,255,0.3)", backgroundColor: on ? kit.activeBg : "transparent" }}>
          {on ? <Ionicons name="checkmark" size={14} color={kit.activeInk} /> : null}
        </View>
        <Avatar uri={getAvatarUrl(item.user.avatarImageUrl)} size={40} name={name} />
        <View className="flex-1">
          <View className="flex-row items-center">
            <Text className="text-white text-[14px] font-semibold flex-shrink" style={{ lineHeight: 20 }} numberOfLines={1}>{name}</Text>
            <PremiumMark address={item.user.address} size={15} style={{ height: 20, marginLeft: 3 }}>
              <UserBadge user={item.user} size={14} lineHeight={20} />
            </PremiumMark>
          </View>
          {item.user.username ? <Text className="text-theme-neutrals-400 text-[13px]" numberOfLines={1}>@{item.user.username.replace(/^@/, "")}</Text> : null}
        </View>
      </TouchableOpacity>
    );
  }, [renderPerson, selectMode, selected, toggleSelected, kit.activeBg, kit.activeInk]);

  const actionChip = (key: string, icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void, active?: boolean) => (
    <TouchableOpacity
      key={key}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className="flex-1 flex-row items-center justify-center rounded-[10px]"
      style={{ height: 36, gap: 6, backgroundColor: active ? "rgba(255,255,255,0.14)" : kit.chipBg, borderWidth: 1, borderColor: kit.hairline }}
    >
      <Ionicons name={icon} size={16} color="#fff" />
      <Text className="text-white text-[13px] font-semibold" numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View className="flex-1">
      {open ? (
        <>
          <View className="px-4 pt-3 pb-2">
            <TouchableOpacity
              onPress={() => { setOpenId(null); setSearch(""); }}
              className="flex-row items-center self-start"
              style={{ minHeight: 32 }}
              accessibilityRole="button"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="chevron-back" size={18} color={MUTED} />
              <Text className="text-theme-neutrals-400 text-[13px] font-medium ml-1">{t("network.allLists")}</Text>
            </TouchableOpacity>
            <View className="flex-row items-center mt-1">
              <View className="flex-1">
                <Text className="text-white text-[18px] font-semibold" numberOfLines={1}>{labelOf(open)}</Text>
                <Text className="text-theme-neutrals-400 text-[12px]" numberOfLines={1}>
                  {t("network.peopleCount", { count: open.members.length, n: formatCount(open.members.length) })} · {t("network.privateList")}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => openOptions(open)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={t("network.listOptions", { name: labelOf(open) })}
              >
                <Ionicons name="ellipsis-horizontal" size={20} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
          {open.members.length > 0 ? (
            <View className="flex-row px-4 pb-2" style={{ gap: 8 }} accessibilityRole="toolbar">
              {actionChip("message", "chatbubble-outline", t("network.listMessage"), () => setBroadcast({ kind: "message", recipients: open.members, audience: labelOf(open) }))}
              {actionChip("share", "share-outline", t("network.listShare"), () => setBroadcast({ kind: "share", recipients: open.members, audience: labelOf(open) }))}
              {actionChip("select", "checkmark-done-outline", selectMode ? t("common.cancel") : t("network.listSelect"), () => { setSelectMode((v) => !v); setSelected([]); }, selectMode)}
            </View>
          ) : null}
          <View className="px-4 pb-2">
            <View className="flex-row items-center bg-theme-neutrals-800/60 rounded-xl px-3 h-10">
              <Ionicons name="search" size={18} color={MUTED} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder={t("network.searchList")}
                placeholderTextColor={MUTED}
                autoCorrect={false}
                autoCapitalize="none"
                className="flex-1 ml-2 text-white text-[15px]"
                style={FIELD_TEXT}
              />
            </View>
          </View>
          {loading ? (
            <View className="flex-1 items-center justify-center"><DeHubLoader size={56} /></View>
          ) : error ? (
            <LoadErrorState message={t("network.actionFailed")} onRetry={() => setReloadKey((k) => k + 1)} />
          ) : (
            <FlatList
              data={shown}
              renderItem={renderMember}
              keyExtractor={(item) => item.user.address}
              ItemSeparatorComponent={ItemSeparatorComponent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ flexGrow: 1 }}
              ListEmptyComponent={
                <View className="items-center justify-center py-16 px-8">
                  <ThemePanel className="bg-theme-neutrals-800/30 rounded-2xl p-5 mb-4" style={tile}>
                    <Ionicons name="list-outline" size={36} color={MUTED} />
                  </ThemePanel>
                  <Text className="text-white text-[16px] font-semibold text-center mb-1">
                    {search ? t("network.noFiltered") : t("network.listEmpty")}
                  </Text>
                  {!search ? (
                    <Text className="text-theme-neutrals-400 text-[14px] text-center leading-5">{t("network.listEmptyDesc")}</Text>
                  ) : null}
                </View>
              }
            />
          )}
          {selectMode ? (
            <View className="flex-row items-center mx-2 mb-2 rounded-2xl p-1.5" style={{ gap: 4, backgroundColor: "rgba(9,9,11,0.92)", borderWidth: 1, borderColor: kit.hairline }}>
              <TouchableOpacity
                onPress={() => setSelected(selected.length === shown.length && shown.length > 0 ? [] : shown.map((m) => m.user.address.toLowerCase()))}
                accessibilityRole="button"
                className="px-3 justify-center rounded-xl"
                style={{ height: 40 }}
              >
                <Text className="text-white text-[13px] font-semibold">
                  {selected.length === shown.length && shown.length > 0 ? t("network.selectNone") : t("network.selectedCount", { count: selected.length })}
                </Text>
              </TouchableOpacity>
              <View className="flex-1" />
              {([
                ["message", "chatbubble-outline", t("network.listMessage"), () => setBroadcast({ kind: "message", recipients: selected, audience: t("network.selectedPeople", { count: selected.length }) })],
                ["share", "share-outline", t("network.listShare"), () => setBroadcast({ kind: "share", recipients: selected, audience: t("network.selectedPeople", { count: selected.length }) })],
                ["add", "bookmark-outline", t("network.addToList"), () => setAddOpen(true)],
                ["remove", "remove-circle-outline", t("network.removeSelected"), () => {
                  const picked = [...selected];
                  onRemoveMembers(open.id, picked);
                  setSelected([]);
                  onToast?.(t("network.removedManyFromList", { count: picked.length, list: labelOf(open) }));
                }],
              ] as const).map(([key, icon, label, run]) => (
                <TouchableOpacity
                  key={key}
                  onPress={run}
                  disabled={selected.length === 0}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  className="items-center justify-center rounded-xl"
                  style={{ width: 40, height: 40, opacity: selected.length === 0 ? 0.35 : 1 }}
                >
                  <Ionicons name={icon} size={19} color="#fff" />
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          <GlassModal visible={addOpen} onClose={() => setAddOpen(false)} presentation="bottom" maxHeight="70%" scrollable>
            <View className="pb-4">
              <Text className="text-white text-[17px] font-semibold px-4 pt-2 pb-3" numberOfLines={1}>{t("network.addSelectedToList", { count: selected.length })}</Text>
              {groups.filter((g) => g.id !== open.id).length === 0 ? (
                <Text className="text-theme-neutrals-400 text-[13px] px-4 py-3">{t("network.noOtherLists")}</Text>
              ) : groups.filter((g) => g.id !== open.id).map((g) => (
                <TouchableOpacity
                  key={g.id}
                  onPress={() => {
                    onAddMembers(g.id, selected);
                    setAddOpen(false);
                    onToast?.(t("network.addedToList", { count: selected.length, list: labelOf(g) }));
                  }}
                  accessibilityRole="button"
                  className="flex-row items-center px-4"
                  style={{ minHeight: 44 }}
                >
                  <Text className="flex-1 text-white text-[15px] font-medium" numberOfLines={1}>{labelOf(g)}</Text>
                  <Text className="text-theme-neutrals-400 text-[12px]">{formatCount(g.members.length)}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </GlassModal>
        </>
      ) : (
        <FlatList
          data={groups}
          keyExtractor={(g) => g.id}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1 }}
          ItemSeparatorComponent={ItemSeparatorComponent}
          ListHeaderComponent={
            <View className="px-4 pt-3 pb-2">
              {groups.length < MAX_GROUPS ? (
                <View className="flex-row items-center" style={{ gap: 8 }}>
                  <View className="flex-1 bg-theme-neutrals-800/60 rounded-xl px-3 h-10 justify-center">
                    <TextInput
                      value={newName}
                      onChangeText={setNewName}
                      placeholder={t("network.newListName")}
                      placeholderTextColor={MUTED}
                      maxLength={MAX_GROUP_NAME}
                      returnKeyType="done"
                      onSubmitEditing={create}
                      className="text-white text-[15px]"
                      style={FIELD_TEXT}
                    />
                  </View>
                  <TouchableOpacity onPress={create} disabled={!newName.trim()} activeOpacity={0.85} accessibilityRole="button" style={{ opacity: newName.trim() ? 1 : 0.45 }}>
                    <View className="h-10 px-4 rounded-[10px] bg-white items-center justify-center">
                      <Text className="text-zinc-950 text-[14px] font-semibold">{t("network.createList")}</Text>
                    </View>
                  </TouchableOpacity>
                </View>
              ) : null}
              <Text className="text-theme-neutrals-400 text-[13px] leading-[18px] mt-2">{t("network.listsHint")}</Text>
            </View>
          }
          renderItem={({ item: group }) => (
            <TouchableOpacity
              onPress={() => setOpenId(group.id)}
              activeOpacity={0.6}
              className="flex-row items-center px-4"
              style={{ minHeight: 56 }}
              accessibilityRole="button"
            >
              <View className="w-9 h-9 rounded-lg bg-theme-neutrals-800/60 items-center justify-center" style={tile}>
                <Ionicons name={group.id === FAVORITES_GROUP_ID ? "heart" : "list-outline"} size={18} color="#fff" />
              </View>
              <View className="flex-1 ml-3">
                <Text className="text-white text-[15px] font-semibold" numberOfLines={1}>{labelOf(group)}</Text>
                <Text className="text-theme-neutrals-400 text-[13px]">
                  {t("network.peopleCount", { count: group.members.length, n: formatCount(group.members.length) })}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => openOptions(group)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={t("network.listOptions", { name: labelOf(group) })}
                style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
              >
                <Ionicons name="ellipsis-vertical" size={18} color={MUTED} />
              </TouchableOpacity>
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            <View className="items-center justify-center py-16 px-8">
              <ThemePanel className="bg-theme-neutrals-800/30 rounded-2xl p-5 mb-4" style={tile}>
                <Ionicons name="list-outline" size={36} color={MUTED} />
              </ThemePanel>
              <Text className="text-white text-[16px] font-semibold text-center mb-1">{t("network.noLists")}</Text>
              <Text className="text-theme-neutrals-400 text-[14px] text-center leading-5">{t("network.noListsDesc")}</Text>
            </View>
          }
        />
      )}

      <GlassModal visible={!!optionsFor} onClose={closeOptions} presentation="bottom" maxHeight="70%" scrollable>
        {optionsFor ? (
          <View className="pb-4">
            <Text className="text-white text-[17px] font-semibold px-4 pt-2 pb-3" numberOfLines={1}>{labelOf(optionsFor)}</Text>
            {optionsView === "menu" ? (
              <>
                {optionsFor.id !== FAVORITES_GROUP_ID ? (
                  <View className="flex-row items-center px-4 pb-2" style={{ gap: 8 }}>
                    <View className="flex-1 bg-theme-neutrals-800/60 rounded-xl px-3 h-10 justify-center">
                      <TextInput
                        value={rename}
                        onChangeText={setRename}
                        maxLength={MAX_GROUP_NAME}
                        accessibilityLabel={t("network.rename")}
                        className="text-white text-[15px]"
                        style={FIELD_TEXT}
                      />
                    </View>
                    <TouchableOpacity
                      onPress={() => { onRename(optionsFor.id, rename); closeOptions(); }}
                      disabled={!rename.trim() || rename.trim() === optionsFor.name}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      style={{ opacity: rename.trim() && rename.trim() !== optionsFor.name ? 1 : 0.45 }}
                    >
                      <View className="h-10 px-4 rounded-[10px] bg-white items-center justify-center">
                        <Text className="text-zinc-950 text-[14px] font-semibold">{t("network.rename")}</Text>
                      </View>
                    </TouchableOpacity>
                  </View>
                ) : null}
                {optionsIndex > 0 ? (
                  <OptionRow icon="arrow-up" label={t("network.moveUp")} onPress={() => onMove(optionsFor.id, -1)} />
                ) : null}
                {optionsIndex >= 0 && optionsIndex < groups.length - 1 ? (
                  <OptionRow icon="arrow-down" label={t("network.moveDown")} onPress={() => onMove(optionsFor.id, 1)} />
                ) : null}
                <OptionRow icon="trash-outline" label={t("network.deleteList")} danger onPress={() => setOptionsView("delete")} />
              </>
            ) : (
              <View className="px-4">
                <Text className="text-white text-[16px] font-semibold mb-1">{t("network.deleteListTitle", { name: labelOf(optionsFor) })}</Text>
                <Text className="text-theme-neutrals-400 text-[14px] leading-5 mb-4">{t("network.deleteListBody")}</Text>
                <View className="flex-row" style={{ gap: 8 }}>
                  <TouchableOpacity className="flex-1" activeOpacity={0.85} onPress={() => setOptionsView("menu")} accessibilityRole="button">
                    <View className="h-[42px] rounded-[10px] bg-theme-neutrals-800 items-center justify-center">
                      <Text className="text-white text-[14px] font-semibold">{t("common.cancel")}</Text>
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    className="flex-1"
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    onPress={() => {
                      onDelete(optionsFor.id);
                      if (openId === optionsFor.id) setOpenId(null);
                      closeOptions();
                    }}
                  >
                    <View className="h-[42px] rounded-[10px] items-center justify-center" style={{ backgroundColor: "rgba(239,68,68,0.16)" }}>
                      <Text className="text-[14px] font-semibold" style={{ color: DANGER }}>{t("network.deleteList")}</Text>
                    </View>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        ) : null}
      </GlassModal>
      <ListBroadcastSheet
        kind={broadcast?.kind ?? null}
        audience={broadcast?.audience ?? ""}
        recipients={broadcast?.recipients ?? []}
        me={viewerAddress}
        onClose={() => setBroadcast(null)}
      />
    </View>
  );
}

function OptionRow({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.6} className="flex-row items-center px-4" style={{ minHeight: 48 }} accessibilityRole="button">
      <Ionicons name={icon} size={20} color={danger ? DANGER : "#fff"} />
      <Text
        className={danger ? "flex-1 ml-3 text-[15px] font-medium" : "flex-1 ml-3 text-white text-[15px] font-medium"}
        style={danger ? { color: DANGER } : undefined}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}
