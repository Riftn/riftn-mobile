/**
 * Under "Who can see this": which of your lists the post goes to, and who on
 * them is left out. Same as web's ListAudiencePicker.
 */
import React, { useMemo, useState } from "react";
import { FlatList, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import Avatar from "../common/Avatar";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { BulkTick, CHECKED_FILL } from "../DM/BulkChatBar";
import GlassModal from "../ui/GlassModal";
import LoadErrorState from "../ui/LoadErrorState";
import SheetEmpty from "../ui/SheetEmpty";
import { KitButton } from "../page/PageKit";
import { SEARCH_INPUT_CLEAR, useSearchFieldMaterial } from "../../hooks/useSearchFieldMaterial";
import { useListPeople } from "../../hooks/useNetworkPeople";
import { FAVORITES_GROUP_ID, type FollowGroup } from "../../libs/follow-groups";
import { formatCount } from "../../libs/format-count";
import { listReach, toggleList, type ListAudience } from "../../libs/post-lists";
import { personName } from "../../libs/person-name";
import { getAvatarUrl } from "../../libs";
import { ScreenNames } from "../../navigation/ScreenNames";

interface Props {
  value: ListAudience;
  onChange: (value: ListAudience) => void;
  groups: FollowGroup[];
  ready: boolean;
  me?: string | null;
}

/** "247 people": how many the post reaches. */
export function useListReach(audience: ListAudience, groups: FollowGroup[], me?: string | null): string {
  const { t } = useTranslation();
  const picked = useMemo(() => groups.filter((g) => audience.lists.includes(g.id)), [groups, audience.lists]);
  const people = useListPeople(me ?? "", picked);
  const out = new Set(audience.except.map((p) => p.address));
  // The lists as saved answer at once; their rows leave out people you no longer follow.
  const n = people.complete
    ? people.items.filter((item) => !out.has(item.user.address.toLowerCase())).length
    : listReach(audience, groups, me).length;
  return t("network.peopleCount", { count: n, n: formatCount(n) });
}

export function Chip({ label, on = false, icon, onPress, a11y }: { label: string; on?: boolean; icon?: "X" | "Plus"; onPress: () => void; a11y?: string }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      accessibilityState={{ selected: on }}
      hitSlop={{ top: 6, bottom: 6 }}
      className={`mr-1 mb-1 max-w-full flex-row items-center rounded-lg px-2.5 py-1 border ${on ? "bg-white/10 border-white/70" : "border-white/10"}`}
    >
      {on ? <Icon name="Check" size={12} color="#fff" /> : icon === "Plus" ? <Icon name="Plus" size={12} color="#fff" /> : null}
      <Text numberOfLines={1} className={`text-xs flex-shrink ${on ? "text-white font-semibold ml-1" : `text-white/60${icon === "Plus" ? " ml-1" : ""}`}`}>{label}</Text>
      {icon === "X" ? <View className="ml-1"><Icon name="X" size={12} color="#fff" /></View> : null}
    </TouchableOpacity>
  );
}

export default function ListAudiencePicker({ value, onChange, groups, ready, me }: Props) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const [excepting, setExcepting] = useState(false);
  if (!ready) return <View className="h-7" />;
  if (!groups.length) {
    return (
      <View className="flex-row flex-wrap items-center">
        <Text className="text-theme-neutrals-400 text-xs mr-2 mb-1">{t("postVisibility.noLists")}</Text>
        <Chip label={t("postVisibility.makeList")} onPress={() => navigation.navigate(ScreenNames.FollowList, { address: me, initialTab: "lists", isOwnProfile: true })} />
      </View>
    );
  }
  return (
    <View>
      <View className="flex-row flex-wrap">
        {groups.map((group) => (
          <Chip
            key={group.id}
            label={group.id === FAVORITES_GROUP_ID ? t("network.favorites") : group.name}
            on={value.lists.includes(group.id)}
            onPress={() => onChange(toggleList(value, group.id))}
          />
        ))}
      </View>
      {value.lists.length ? (
        <View className="flex-row flex-wrap items-center mt-1">
          <Text className="text-theme-neutrals-400 text-xs mr-2 mb-1">{t("postVisibility.except")}</Text>
          {value.except.map((person) => (
            <Chip
              key={person.address}
              icon="X"
              label={person.name}
              a11y={t("postVisibility.letBackIn", { name: person.name })}
              onPress={() => onChange({ ...value, except: value.except.filter((p) => p.address !== person.address) })}
            />
          ))}
          <Chip icon="Plus" label={t("postVisibility.add")} onPress={() => setExcepting(true)} />
        </View>
      ) : null}
      <ExceptSheet visible={excepting} onClose={() => setExcepting(false)} value={value} onChange={onChange} groups={groups} me={me} />
    </View>
  );
}

function ExceptSheet({ visible, onClose, value, onChange, groups, me }: Omit<Props, "ready"> & { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const searchMaterial = useSearchFieldMaterial();
  const picked = useMemo(() => (visible ? groups.filter((g) => value.lists.includes(g.id)) : []), [visible, groups, value.lists]);
  const people = useListPeople(me ?? "", picked);
  const q = query.trim().toLowerCase();
  const shown = people.items.filter(({ user }) => !q || user.displayName?.toLowerCase().includes(q) || user.username?.toLowerCase().includes(q));
  const out = new Set(value.except.map((p) => p.address));

  return (
    <GlassModal surface="theme" visible={visible} onClose={onClose} presentation="bottom" dragFromContent>
      <View className="px-4 pb-4" style={{ flexShrink: 1 }}>
        <Text className="text-lg font-semibold text-white pt-1 pb-3">{t("postVisibility.exceptTitle")}</Text>
        <View className="flex-row items-center px-3 mb-2" style={[{ height: 44, borderRadius: 12 }, searchMaterial.surface]}>
          <Icon name="Search" size={16} color="#A6A9AC" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t("network.searchPlaceholder")}
            placeholderTextColor="#A6A9AC"
            onFocus={searchMaterial.onFocus}
            onBlur={searchMaterial.onBlur}
            autoCorrect={false}
            autoCapitalize="none"
            className="flex-1 ml-2 text-white text-sm"
            style={SEARCH_INPUT_CLEAR}
          />
        </View>
        {people.isLoading ? <PageContentSkeleton section round count={6} />
          : people.failed ? <LoadErrorState compact onRetry={people.retry} />
            : (
              <FlatList
                data={shown}
                keyExtractor={(item) => item.user.address}
                style={{ height: 360, flexShrink: 1 }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                ListEmptyComponent={<SheetEmpty icon="search" text={t("follow.noResults")} />}
                renderItem={({ item: { user } }) => {
                  const address = user.address.toLowerCase();
                  const name = personName(user, t("digest.someone"));
                  const ticked = out.has(address);
                  return (
                    <TouchableOpacity
                      activeOpacity={0.7}
                      accessibilityRole="checkbox"
                      accessibilityLabel={name}
                      accessibilityState={{ checked: ticked }}
                      onPress={() => onChange({
                        ...value,
                        except: ticked ? value.except.filter((p) => p.address !== address) : [...value.except, { address, name }],
                      })}
                      className="flex-row items-center rounded-xl overflow-hidden px-2 py-2"
                    >
                      {ticked ? <View style={CHECKED_FILL} /> : null}
                      <Avatar uri={getAvatarUrl(user.avatarImageUrl)} size={40} name={name} />
                      <View className="flex-1 mx-3">
                        <Text className="text-white text-[15px] font-semibold" numberOfLines={1}>{name}</Text>
                        {user.username ? <Text className="text-theme-neutrals-400 text-[13px]" numberOfLines={1}>@{user.username}</Text> : null}
                      </View>
                      <BulkTick checked={ticked} />
                    </TouchableOpacity>
                  );
                }}
              />
            )}
        <KitButton label={t("common.done")} onPress={onClose} style={{ marginTop: 12 }} />
      </View>
    </GlassModal>
  );
}
