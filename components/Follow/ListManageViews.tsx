/**
 * Managing one of your lists: how it looks, merging others into it, and
 * ticking who is on it. The first two are steps inside the list's own ⋮ drawer.
 */
import React, { useState } from "react";
import { FlatList, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import LoadErrorState from "../ui/LoadErrorState";
import Avatar from "../common/Avatar";
import NameBadge from "../common/NameBadge";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { ButtonLoader } from "../DeHubLoader";
import { KitButton, PageEmpty, useKitColors } from "../page/PageKit";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useNetworkPeople } from "../../hooks/useNetworkPeople";
import { prepareImageForUpload } from "../../libs/assets.util";
import { storageImageSource } from "../../libs/cdnImage";
import { FAVORITES_GROUP_ID, type FollowGroup } from "../../libs/follow-groups";
import { LIST_COLORS, LIST_ICONS, type ListColor, type ListIcon, type ListLook } from "../../libs/follow-group-looks";
import { formatCount } from "../../libs/format-count";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { getAvatarUrl } from "../../libs/misc";
import { PAGE_LEAD } from "../../libs/pageLead";
import { runWithPermissions } from "../../libs/permissions.util";
import { contentTypeForExtension, fileExtension, uploadLocalFileToBucket } from "../../libs/storage-upload";
import { toastError } from "../../libs/toast";
import type { FollowListItem } from "../../services/user.service";

const usualIcon = (id: string) => (id === FAVORITES_GROUP_ID ? "Heart" as const : "List" as const);

/** The square in front of a list: its cover, or its icon on its colour. */
export function ListTile({ id, look }: { id: string; look?: ListLook }) {
  if (look?.cover) {
    return <Image source={storageImageSource(look.cover, 40)} style={{ width: 36, height: 36, borderRadius: 10 }} contentFit="cover" />;
  }
  const name = look?.icon ? LIST_ICONS[look.icon] : usualIcon(id);
  const icon = <Icon name={name} size={20} color="#fff" fill={name === "Heart" ? "#fff" : "none"} />;
  const box = { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" } as const;
  if (!look?.color) return <View style={box}>{icon}</View>;
  return <KeepDarkScope><View style={[box, { backgroundColor: LIST_COLORS[look.color] }]}>{icon}</View></KeepDarkScope>;
}

export function Tick({ on }: { on: boolean }) {
  const kit = useKitColors();
  return (
    <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 1, alignItems: "center", justifyContent: "center", borderColor: on ? kit.activeBg : "rgba(255,255,255,0.3)", backgroundColor: on ? kit.activeBg : "transparent" }}>
      {on ? <Icon name="Check" size={14} color={kit.activeInk} /> : null}
    </View>
  );
}

/** Colour, icon and cover of a list. Each tap is saved at once. */
export function ListLookView({ group, look, onChange }: { group: FollowGroup; look?: ListLook; onChange: (patch: ListLook) => void }) {
  const { t } = useTranslation();
  const [uploading, setUploading] = useState(false);
  const pickCover = () =>
    runWithPermissions(["photos"], async () => {
      const pick = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [3, 1], quality: 0.85 });
      const asset = !pick.canceled ? pick.assets?.[0] : null;
      if (!asset?.uri) return;
      setUploading(true);
      try {
        const { uri } = await prepareImageForUpload(asset);
        const ext = fileExtension({ uri }, "jpg");
        onChange({
          cover: await uploadLocalFileToBucket({
            bucket: "community-media",
            path: `list-covers/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`,
            uri,
            contentType: contentTypeForExtension(ext, "image/jpeg"),
          }),
        });
      } catch {
        toastError(t("events.coverUploadFailed"));
      } finally {
        setUploading(false);
      }
    });
  const heading = (words: string) => <Text className="text-theme-neutrals-400 text-[13px] font-semibold px-4 pt-4 pb-2">{words}</Text>;
  const colors: (ListColor | undefined)[] = [undefined, ...(Object.keys(LIST_COLORS) as ListColor[])];
  const icons: (ListIcon | undefined)[] = [undefined, ...(Object.keys(LIST_ICONS) as ListIcon[])];
  return (
    <View>
      <View className="mx-4">
        <TouchableOpacity
          onPress={pickCover}
          disabled={uploading}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={look?.cover ? t("events.changeCover") : t("events.addCoverPhoto")}
          className="flex-row items-center justify-center rounded-xl border border-white/10 overflow-hidden"
          style={{ height: 96, gap: 8 }}
        >
          {look?.cover && !uploading
            ? <Image source={storageImageSource(look.cover, 400)} style={{ width: "100%", height: "100%" }} contentFit="cover" />
            : (
              <>
                {uploading ? <ButtonLoader size={20} /> : <Icon name="Image" size={20} color="#fff" />}
                <Text className="text-white text-[14px] font-medium">{t("events.addCoverPhoto")}</Text>
              </>
            )}
        </TouchableOpacity>
        {look?.cover && !uploading ? (
          <TouchableOpacity onPress={() => onChange({ cover: undefined })} accessibilityRole="button" className="self-start justify-center" style={{ minHeight: 40 }}>
            <Text className="text-white text-[13px] font-semibold">{t("events.removeCover")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {heading(t("network.listColor"))}
      <View className="flex-row flex-wrap px-3" accessibilityRole="radiogroup">
        {colors.map((color, index) => {
          const on = look?.color === color;
          const swatch = (
            <View
              className={color ? undefined : "border border-white/20"}
              style={{ width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: color ? LIST_COLORS[color] : undefined }}
            >
              {on ? <Icon name="Check" size={16} color="#fff" /> : null}
            </View>
          );
          return (
            <TouchableOpacity
              key={color ?? "none"}
              onPress={() => onChange({ color })}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={color ? `${t("network.listColor")} ${index}` : t("network.noColor")}
              className="items-center justify-center"
              style={{ width: "11.11%", height: 44 }}
            >
              {color ? <KeepDarkScope>{swatch}</KeepDarkScope> : swatch}
            </TouchableOpacity>
          );
        })}
      </View>
      {heading(t("network.listIcon"))}
      <View className="flex-row flex-wrap px-3" accessibilityRole="radiogroup">
        {icons.map((icon, index) => {
          const on = look?.icon === icon;
          return (
            <TouchableOpacity
              key={icon ?? "usual"}
              onPress={() => onChange({ icon })}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${t("network.listIcon")} ${index + 1}`}
              style={{ width: "14.28%", height: 46, padding: 2 }}
            >
              <View className="flex-1 items-center justify-center rounded-[10px]" style={{ borderWidth: 1, borderColor: on ? "rgba(255,255,255,0.4)" : "transparent", backgroundColor: on ? "rgba(255,255,255,0.12)" : undefined }}>
                <Icon name={icon ? LIST_ICONS[icon] : usualIcon(group.id)} size={20} color="#fff" />
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

/** Bring the people of other lists onto this one. */
export function MergeListsView({ group, groups, nameOf, onMerge }: {
  group: FollowGroup;
  groups: FollowGroup[];
  nameOf: (group: FollowGroup) => string;
  onMerge: (others: string[], removeOthers: boolean) => void;
}) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<string[]>([]);
  const [remove, setRemove] = useState(false);
  const row = (key: string, on: boolean, label: string, onPress: () => void, count?: number) => (
    <TouchableOpacity key={key} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} className="flex-row items-center px-4" style={{ minHeight: 48, gap: 12 }}>
      <Tick on={on} />
      <Text className="flex-1 text-white text-[15px] font-medium" numberOfLines={count === undefined ? 2 : 1}>{label}</Text>
      {count === undefined ? null : <Text className="text-theme-neutrals-400 text-[12px]">{formatCount(count)}</Text>}
    </TouchableOpacity>
  );
  return (
    <View>
      <Text className="text-theme-neutrals-400 text-[13px] leading-[18px] px-4 pb-2">{t("network.mergeHint", { name: nameOf(group) })}</Text>
      {groups.filter((g) => g.id !== group.id).map((g) => {
        const on = picked.includes(g.id);
        return row(g.id, on, nameOf(g), () => setPicked(on ? picked.filter((id) => id !== g.id) : [...picked, g.id]), g.members.length);
      })}
      <View className="border-t border-white/10 mt-1 pt-1">
        {row("remove", remove, t("network.mergeRemove"), () => setRemove((v) => !v))}
      </View>
      <View className="px-4 pt-2">
        <KitButton label={t("network.mergeButton", { count: picked.length })} disabled={!picked.length} onPress={() => onMerge(picked, remove)} />
      </View>
    </View>
  );
}

/** Everyone you follow with a tick for who is on the list: change many, save once. */
export function ListPeopleSheet({ visible, group, name, me, onSave, onClose }: {
  visible: boolean;
  group: FollowGroup;
  name: string;
  me: string;
  onSave: (add: string[], remove: string[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim(), 250);
  const [changes, setChanges] = useState<Record<string, boolean>>({});
  const people = useNetworkPeople(me, me, { tab: "following", sort: "az", search: query }, visible);
  const edits = Object.entries(changes);
  const close = () => { setSearch(""); setChanges({}); onClose(); };
  const toggle = (address: string) => setChanges(({ [address]: was, ...rest }) =>
    (was === undefined ? { ...rest, [address]: !group.members.includes(address) } : rest));

  const renderItem = ({ item }: { item: FollowListItem }) => {
    const address = item.user.address.toLowerCase();
    const on = changes[address] ?? group.members.includes(address);
    const label = item.user.displayName || item.user.username || item.user.address;
    return (
      <TouchableOpacity onPress={() => toggle(address)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} className="flex-row items-center px-4 py-2" style={{ gap: 12, minHeight: 56 }}>
        <Tick on={on} />
        <Avatar uri={getAvatarUrl(item.user.avatarImageUrl)} size={38} name={label} />
        <View className="flex-1">
          <View className="flex-row items-center">
            <Text className="text-white text-[14px] font-semibold flex-shrink" style={{ lineHeight: 20 }} numberOfLines={1}>{label}</Text>
            <NameBadge user={item.user} size={14} lineHeight={20} />
          </View>
          {item.user.username ? <Text className="text-theme-neutrals-400 text-[13px]" numberOfLines={1}>@{item.user.username.replace(/^@/, "")}</Text> : null}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <GlassModal visible={visible} onClose={close} presentation="bottom" dragFromContent maxHeight="85%">
      <View className="px-4 pt-3 pb-3">
        <Text className="text-white font-bold text-lg" numberOfLines={1}>{t("network.peopleOn", { name })}</Text>
        <TextInput
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t("network.searchPlaceholder")}
          placeholderTextColor="#8B8D90"
          accessibilityLabel={t("network.searchPlaceholder")}
          className="mt-3 bg-white/5 border border-white/10 rounded-[12px] px-4 py-3 text-white text-sm"
        />
      </View>
      <View style={{ height: 400 }}>
        {people.isLoading ? <PageContentSkeleton section count={5} style={{ paddingVertical: 12 }} />
          : people.failed ? <LoadErrorState art="accounts" onRetry={() => void people.refetch()} />
          : (
            <FlatList
              renderScrollComponent={(props) => <SheetScrollView {...props} />}
              keyboardShouldPersistTaps="handled"
              data={people.items}
              extraData={changes}
              renderItem={renderItem}
              keyExtractor={(item) => item.user.address}
              onEndReached={people.loadMore}
              onEndReachedThreshold={PAGE_LEAD}
              ListEmptyComponent={<PageEmpty icon="accounts" title={query ? t("follow.noResults") : t("network.followNobody")} />}
            />
          )}
      </View>
      <View className="px-4 pt-2 pb-4">
        <KitButton
          label={edits.length ? t("network.saveChanges", { count: edits.length }) : t("common.save")}
          disabled={!edits.length}
          onPress={() => {
            onSave(edits.filter(([, on]) => on).map(([a]) => a), edits.filter(([, on]) => !on).map(([a]) => a));
            close();
          }}
        />
      </View>
    </GlassModal>
  );
}
