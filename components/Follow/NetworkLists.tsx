/**
 * The Lists tab of My Network: your own lists of people you follow (the same
 * lists web keeps, which also filter the Following feed). Tap a list to see
 * who is in it; ⋮ renames, moves or deletes it.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, TouchableOpacity, TextInput, FlatList, Keyboard, type TextInputProps } from "react-native";
import { Image } from "expo-image";
import Icon, { type IconName } from "../ui/Icon";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import PageContentSkeleton from "../common/PageContentSkeleton";
import LoadErrorState from "../ui/LoadErrorState";
import { FIELD_TEXT } from "../../theme/inputs";
import { SEARCH_INPUT_CLEAR, useSearchFieldMaterial } from "../../hooks/useSearchFieldMaterial";
import { formatCount } from "../../libs/format-count";
import type { FollowListItem } from "../../services/user.service";
import { useListMembers, warmListMembers, type NetworkSort } from "../../hooks/useNetworkPeople";
import { FAVORITES_GROUP_ID, MAX_GROUPS, MAX_GROUP_NAME, type FollowGroup } from "../../libs/follow-groups";
import Avatar from "../common/Avatar";
import { getAvatarUrl } from "../../libs/misc";
import { KitButton, PageEmpty, PaneRow, ScenePane, useKitColors } from "../page/PageKit";
import ListBroadcastSheet, { WaitingBroadcasts } from "./ListBroadcastSheet";
import ListInviteView from "./ListInviteView";
import { ListLookView, ListPeopleSheet, ListTile, MergeListsView, Tick } from "./ListManageViews";
import type { ListLook, ListLooks } from "../../libs/follow-group-looks";
import { storageImageSource } from "../../libs/cdnImage";
import { ScreenNames } from "../../navigation/ScreenNames";
import NameBadge from "../common/NameBadge";

const MUTED = "#A1A1AA";
const DANGER = "#EF4444";
/** Lists read ahead while this tab is open, so opening one is instant. */
const WARM_LISTS = 6;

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
  /** The tab in front. Behind another one it stays drawn, back on the list of lists. */
  active: boolean;
  viewerAddress: string;
  groups: FollowGroup[];
  /** False until this phone knows which lists there are. */
  ready: boolean;
  sort: NetworkSort;
  onCreate: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, step: -1 | 1) => void;
  looks: ListLooks;
  onLook: (id: string, patch: ListLook) => void;
  onDuplicate: (id: string, name: string) => void;
  onMerge: (id: string, others: string[], removeOthers: boolean) => void;
  /** Open list, so the row menu can offer "Remove from <list>". */
  onOpenList: (group: FollowGroup | null) => void;
  renderPerson: (item: FollowListItem) => React.ReactElement;
  ItemSeparatorComponent: React.ComponentType<any>;
  /** Select and act: put picked people on another list, or take them off this one. */
  onAddMembers: (id: string, addresses: string[]) => void;
  onRemoveMembers: (id: string, addresses: string[]) => void;
  onToast?: (message: string) => void;
}

function NetworkLists({
  active,
  viewerAddress,
  groups,
  ready,
  sort,
  onCreate,
  onRename,
  onDelete,
  onMove,
  looks,
  onLook,
  onDuplicate,
  onMerge,
  onOpenList,
  renderPerson,
  ItemSeparatorComponent,
  onAddMembers,
  onRemoveMembers,
  onToast,
}: Props) {
  const { t } = useTranslation();
  const kit = useKitColors();
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const navigation = useNavigation<any>();
  const [sending, setSending] = useState(false);
  /** Who "Send to each" goes to; kept while the sheet slides away. */
  const [sendTo, setSendTo] = useState<string[]>([]);
  const openSend = (recipients: string[]) => { setSendTo(recipients); setSending(true); };
  const [addOpen, setAddOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [search, setSearch] = useState("");
  const [optionsFor, setOptionsFor] = useState<FollowGroup | null>(null);
  const [optionsView, setOptionsView] = useState<"menu" | "delete" | "look" | "merge" | "invite">("menu");
  const [peopleOpen, setPeopleOpen] = useState(false);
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

  // Coming back to the tab starts at the list of lists.
  if (!active && openId) {
    setOpenId(null);
    setSearch("");
  }

  const queryClient = useQueryClient();
  useEffect(() => {
    if (!active) return;
    warmListMembers(queryClient, viewerAddress, groups.filter((g) => g.members.length > 0).slice(0, WARM_LISTS));
  }, [active, groups, queryClient, viewerAddress]);
  const { items: members, isLoading: loading, failed: error, refetch } = useListMembers(viewerAddress, open);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = q
      ? members.filter((m) => (m.user.displayName || "").toLowerCase().includes(q) || (m.user.username || "").toLowerCase().includes(q))
      : members;
    return sortLocally(rows, sort);
  }, [members, search, sort]);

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
  const duplicate = (group: FollowGroup) => {
    const copied = (name: string) => t("network.copyName", { name });
    // The word for "copy" stays readable on a list with a long name.
    onDuplicate(group.id, copied(labelOf(group).slice(0, MAX_GROUP_NAME - copied("").length)));
  };
  const optionsIndex = optionsFor ? groups.findIndex((g) => g.id === optionsFor.id) : -1;

  const toggleSelected = useCallback((address: string) => {
    const key = address.toLowerCase();
    setSelected((prev) => (prev.includes(key) ? prev.filter((a) => a !== key) : [...prev, key]));
  }, []);

  const renderMember = useCallback(({ item, index }: { item: FollowListItem; index: number }) => {
    const inPane = (row: React.ReactElement) => <PaneRow first={index === 0} last={index === shown.length - 1}>{row}</PaneRow>;
    if (!selectMode) return inPane(renderPerson(item));
    const key = item.user.address.toLowerCase();
    const on = selected.includes(key);
    const name = item.user.displayName || item.user.username || item.user.address;
    return inPane(
      <TouchableOpacity
        onPress={() => toggleSelected(key)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on }}
        accessibilityLabel={name}
        className="flex-row items-center px-4 py-2.5"
        style={{ gap: 12, backgroundColor: on ? "rgba(255,255,255,0.07)" : undefined }}
      >
        <Tick on={on} />
        <Avatar uri={getAvatarUrl(item.user.avatarImageUrl)} size={40} name={name} />
        <View className="flex-1">
          <View className="flex-row items-center">
            <Text className="text-white text-[14px] font-semibold flex-shrink" style={{ lineHeight: 20 }} numberOfLines={1}>{name}</Text>
            <NameBadge user={item.user} size={14} lineHeight={20} />
          </View>
          {item.user.username ? <Text className="text-theme-neutrals-400 text-[13px]" numberOfLines={1}>@{item.user.username.replace(/^@/, "")}</Text> : null}
        </View>
      </TouchableOpacity>
    );
  }, [renderPerson, selectMode, selected, shown.length, toggleSelected]);

  const actionChip = (key: string, icon: IconName, label: string, onPress: () => void, active?: boolean, iconOnly?: boolean) => (
    <TouchableOpacity accessibilityState={{ selected: active }}
      key={key}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      className={`${iconOnly ? "" : "flex-1 "}flex-row items-center justify-center rounded-[10px]`}
      style={{ height: 36, width: iconOnly ? 44 : undefined, gap: 6, backgroundColor: active ? "rgba(255,255,255,0.14)" : kit.chipBg, borderWidth: 1, borderColor: kit.hairline }}
    >
      <Icon name={icon} size={16} color="#fff" />
      {iconOnly ? null : <Text className="text-white text-[13px] font-semibold flex-shrink" numberOfLines={1}>{label}</Text>}
    </TouchableOpacity>
  );

  return (
    <View className="flex-1">
      {open ? (
        <>
          <Head gap={10}>
            <TouchableOpacity
              onPress={() => { setOpenId(null); setSearch(""); }}
              className="flex-row items-center self-start"
              style={{ minHeight: 24 }}
              accessibilityRole="button"
              hitSlop={{ top: 10, bottom: 8, left: 8, right: 8 }}
            >
              <Icon name="ChevronLeft" size={18} color={MUTED} />
              <Text className="text-theme-neutrals-400 text-[13px] font-medium ml-1">{t("network.allLists")}</Text>
            </TouchableOpacity>
            {looks[open.id]?.cover ? (
              <Image source={storageImageSource(looks[open.id].cover, 400)} style={{ width: "100%", height: 96, borderRadius: 16 }} contentFit="cover" />
            ) : null}
            <View className="flex-row items-center" style={{ gap: 12 }}>
              {looks[open.id] && !looks[open.id].cover ? <ListTile id={open.id} look={looks[open.id]} /> : null}
              <View className="flex-1">
                <Text className="text-white text-[18px] font-semibold" numberOfLines={1}>{labelOf(open)}</Text>
                {open.members.length > 0 ? (
                  <Text className="text-theme-neutrals-400 text-[12px]" numberOfLines={1}>
                    {t("network.peopleCount", { count: open.members.length, n: formatCount(open.members.length) })}
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity
                onPress={() => setPeopleOpen(true)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={t("network.editPeople")}
              >
                <Icon name="UserPlus" size={20} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => openOptions(open)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={t("network.listOptions", { name: labelOf(open) })}
              >
                <Icon name="Ellipsis" size={20} color="#fff" />
              </TouchableOpacity>
            </View>
            {open.members.length > 0 ? (
              <>
                <View className="flex-row" style={{ gap: 8 }} accessibilityRole="toolbar">
                  {actionChip("message", "MessageCircle", t("network.sendToEach"), () => openSend(open.members))}
                  {actionChip("post", "SquarePen", t("network.postToList"), () => navigation.navigate(ScreenNames.Upload, { list: open.id }))}
                  {actionChip("select", selectMode ? "X" : "CheckCheck", selectMode ? t("common.cancel") : t("network.listSelect"), () => { setSelectMode((v) => !v); setSelected([]); }, selectMode, true)}
                </View>
                <Field icon value={search} onChangeText={setSearch} placeholder={t("network.searchList")} autoCorrect={false} autoCapitalize="none" />
              </>
            ) : null}
          </Head>
          {loading ? (
            <PageContentSkeleton section pane count={6} />
          ) : error ? (
            <LoadErrorState art="accounts" onRetry={() => void refetch()} />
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
                <PageEmpty icon="accounts" title={search ? t("network.noFiltered") : t("network.listEmpty")} body={search ? undefined : t("network.listEmptyAdd")} action={search ? undefined : <KitButton label={t("network.editPeople")} onPress={() => setPeopleOpen(true)} />} />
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
                ["message", "MessageCircle", t("network.sendToEach"), () => openSend(selected)],
                ["add", "Bookmark", t("network.addToList"), () => setAddOpen(true)],
                ["remove", "CircleMinus", t("network.removeSelected"), () => {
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
                  <Icon name={icon} size={19} color="#fff" />
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          <GlassModal visible={addOpen} onClose={() => setAddOpen(false)} presentation="bottom" maxHeight="70%" scrollable>
            <View className="pb-4">
              <Text className="text-white text-lg font-bold px-4 pt-2 pb-3" numberOfLines={1}>{t("network.addSelectedToList", { count: selected.length })}</Text>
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
          ListHeaderComponent={<>
            <Head gap={8}>
              {groups.length < MAX_GROUPS ? (
                <View className="flex-row items-center" style={{ gap: 8 }}>
                  <Field
                    value={newName}
                    onChangeText={setNewName}
                    placeholder={t("network.newListName")}
                    maxLength={MAX_GROUP_NAME}
                    returnKeyType="done"
                    onSubmitEditing={create}
                  />
                  <KitButton label={t("network.createList")} onPress={create} disabled={!newName.trim()} />
                </View>
              ) : null}
              <Text className="text-theme-neutrals-400 text-[13px] leading-[18px]">{t("network.listsHint")}</Text>
            </Head>
            <WaitingBroadcasts active={active} />
          </>}
          renderItem={({ item: group, index }) => (
            <PaneRow first={index === 0} last={index === groups.length - 1}><TouchableOpacity
              onPress={() => setOpenId(group.id)}
              activeOpacity={0.6}
              className="flex-row items-center px-4"
              style={{ minHeight: 56 }}
              accessibilityRole="button"
            >
              <ListTile id={group.id} look={looks[group.id]} />
              <View className="flex-1 ml-3">
                <Text className="text-white text-[15px] font-semibold" numberOfLines={1}>{labelOf(group)}</Text>
                {group.members.length > 0 ? (
                  <Text className="text-theme-neutrals-400 text-[13px]">
                    {t("network.peopleCount", { count: group.members.length, n: formatCount(group.members.length) })}
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity
                onPress={() => openOptions(group)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={t("network.listOptions", { name: labelOf(group) })}
                style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="EllipsisVertical" size={18} color={MUTED} />
              </TouchableOpacity>
            </TouchableOpacity></PaneRow>
          )}
          ListEmptyComponent={!ready ? <PageContentSkeleton section pane count={3} /> :
            <PageEmpty icon="accounts" title={t("network.noLists")} body={t("network.noListsDesc")} />
          }
        />
      )}

      <GlassModal visible={!!optionsFor} onClose={closeOptions} onBack={optionsView !== "menu" ? () => setOptionsView("menu") : undefined} presentation="bottom" maxHeight="70%" scrollable>
        {optionsFor ? (
          <View className="pb-4">
            <Text className="text-white text-lg font-bold px-4 pt-2 pb-3" numberOfLines={1}>{optionsView === "merge" ? t("network.mergeTitle", { name: labelOf(optionsFor) }) : optionsView === "invite" ? t("network.invite.title", { name: labelOf(optionsFor) }) : labelOf(optionsFor)}</Text>
            {optionsView === "menu" ? (
              <>
                {optionsFor.id !== FAVORITES_GROUP_ID ? (
                  <View className="flex-row items-center px-4 pb-2" style={{ gap: 8 }}>
                    <Field value={rename} onChangeText={setRename} maxLength={MAX_GROUP_NAME} accessibilityLabel={t("network.rename")} />
                    <KitButton
                      label={t("network.rename")}
                      onPress={() => { onRename(optionsFor.id, rename); closeOptions(); }}
                      disabled={!rename.trim() || rename.trim() === optionsFor.name}
                    />
                  </View>
                ) : null}
                <OptionRow icon="Link" label={t("network.invite.menu")} onPress={() => setOptionsView("invite")} />
                <OptionRow icon="Moon" label={t("network.listLook")} onPress={() => setOptionsView("look")} />
                {groups.length < MAX_GROUPS ? (
                  <OptionRow icon="Copy" label={t("network.duplicateList")} onPress={() => { duplicate(optionsFor); closeOptions(); }} />
                ) : null}
                {groups.length > 1 ? (
                  <OptionRow icon="FolderInput" label={t("network.mergeLists")} onPress={() => setOptionsView("merge")} />
                ) : null}
                {optionsIndex > 0 ? (
                  <OptionRow icon="ArrowUp" label={t("network.moveUp")} onPress={() => onMove(optionsFor.id, -1)} />
                ) : null}
                {optionsIndex >= 0 && optionsIndex < groups.length - 1 ? (
                  <OptionRow icon="ArrowDown" label={t("network.moveDown")} onPress={() => onMove(optionsFor.id, 1)} />
                ) : null}
                <OptionRow icon="Trash2" label={t("network.deleteList")} danger onPress={() => setOptionsView("delete")} />
              </>
            ) : optionsView === "look" ? (
              <ListLookView group={optionsFor} look={looks[optionsFor.id]} onChange={(patch) => onLook(optionsFor.id, patch)} />
            ) : optionsView === "invite" ? (
              <ListInviteView group={optionsFor} name={labelOf(optionsFor)} me={viewerAddress} look={looks[optionsFor.id]} />
            ) : optionsView === "merge" ? (
              <MergeListsView
                group={optionsFor}
                groups={groups}
                nameOf={labelOf}
                onMerge={(others, removeOthers) => {
                  onMerge(optionsFor.id, others, removeOthers);
                  closeOptions();
                  onToast?.(t("network.mergedInto", { count: others.length, list: labelOf(optionsFor) }));
                }}
              />
            ) : (
              <View className="px-4">
                <Text className="text-white text-[16px] font-semibold mb-1">{t("network.deleteListTitle", { name: labelOf(optionsFor) })}</Text>
                <Text className="text-theme-neutrals-400 text-[14px] leading-5 mb-4">{t("network.deleteListBody")}</Text>
                <View className="flex-row" style={{ gap: 8 }}>
                  <KitButton variant="quiet" label={t("common.cancel")} onPress={() => setOptionsView("menu")} style={{ flex: 1 }} />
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
      {open ? (
        <ListPeopleSheet
          visible={peopleOpen}
          group={open}
          name={labelOf(open)}
          me={viewerAddress}
          onSave={(add, remove) => {
            if (add.length) onAddMembers(open.id, add);
            if (remove.length) onRemoveMembers(open.id, remove);
          }}
          onClose={() => setPeopleOpen(false)}
        />
      ) : null}
      <ListBroadcastSheet
        visible={sending}
        recipients={sendTo}
        people={members}
        me={viewerAddress}
        onClose={() => setSending(false)}
      />
    </View>
  );
}

/** Behind another tab nothing the screen does redraws it. */
export default React.memo(NetworkLists, (before, after) => !before.active && !after.active);

/** What stands above the rows. */
function Head({ gap, children }: { gap: number; children: React.ReactNode }) {
  const { flat } = useKitColors();
  return (
    <ScenePane edge openStyle={{ paddingVertical: 12 }}>
      <View style={{ paddingHorizontal: flat ? 16 : 12, gap }}>{children}</View>
    </ScenePane>
  );
}

function Field({ icon, ...input }: TextInputProps & { icon?: boolean }) {
  const { surface, onFocus, onBlur } = useSearchFieldMaterial();
  return (
    <View className={icon ? "flex-row items-center rounded-xl px-3" : "flex-1 flex-row items-center rounded-xl px-3"} style={[surface, { height: 42 }]}>
      {icon ? <View style={{ marginRight: 8 }}><Icon name="Search" size={18} color={MUTED} /></View> : null}
      <TextInput {...input} placeholderTextColor={MUTED} className="flex-1 text-white text-[15px]" style={[FIELD_TEXT, SEARCH_INPUT_CLEAR]} onFocus={onFocus} onBlur={onBlur} />
    </View>
  );
}

function OptionRow({
  icon,
  label,
  onPress,
  danger,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.6} className="flex-row items-center px-4" style={{ minHeight: 48 }} accessibilityRole="button">
      <Icon name={icon} size={20} color={danger ? DANGER : "#fff"} />
      <Text
        className={danger ? "flex-1 ml-3 text-[15px] font-medium" : "flex-1 ml-3 text-white text-[15px] font-medium"}
        style={danger ? { color: DANGER } : undefined}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}
