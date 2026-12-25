/**
 * The ⋮ drawer on a My Network row: everything you can do with one person
 * without opening their profile. "Add to list" and "Block" swap the drawer's
 * content in place instead of stacking a second sheet on top.
 */
import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, TextInput } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Avatar from "../common/Avatar";
import UserBadge from "../common/UserBadge";
import { PremiumMark } from "../Premium/PremiumMark";
import { getAvatarUrl } from "../../libs/misc";
import { FIELD_TEXT } from "../../theme/inputs";
import { FAVORITES_GROUP_ID, MAX_GROUPS, MAX_GROUP_NAME, type FollowGroup } from "../../libs/follow-groups";
import type { FollowListItem } from "../../services/user.service";
import { personName } from "../../libs/person-name";

const DANGER = "#EF4444";
const MUTED = "#A1A1AA";

export type NetworkPersonAction =
  | "profile"
  | "message"
  | "favorite"
  | "mute"
  | "unfollow"
  | "removeFollower"
  | "block"
  | "report"
  | "removeFromList";

interface Props {
  person: FollowListItem | null;
  onClose: () => void;
  /** Your own network: lists, favorites and remove follower are offered. */
  isOwner: boolean;
  isFollowing: boolean;
  followsYou: boolean;
  groups: FollowGroup[];
  /** Set when the drawer was opened from inside a list. */
  currentList?: FollowGroup | null;
  onAction: (action: NetworkPersonAction, person: FollowListItem) => void;
  onToggleList: (groupId: string, address: string) => void;
  onCreateList: (name: string, address: string) => void;
}

function Row({
  icon,
  label,
  onPress,
  danger,
  trailing,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  danger?: boolean;
  trailing?: React.ReactNode;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.6}
      accessibilityRole="button"
      className="flex-row items-center px-4"
      style={{ minHeight: 48 }}
    >
      <Ionicons name={icon} size={20} color={danger ? DANGER : "#fff"} />
      <Text
        className={danger ? "flex-1 ml-3 text-[15px] font-medium" : "flex-1 ml-3 text-white text-[15px] font-medium"}
        style={danger ? { color: DANGER } : undefined}
        numberOfLines={1}
      >
        {label}
      </Text>
      {trailing}
    </TouchableOpacity>
  );
}

export default function NetworkPersonSheet({
  person,
  onClose,
  isOwner,
  isFollowing,
  followsYou,
  groups,
  currentList,
  onAction,
  onToggleList,
  onCreateList,
}: Props) {
  const { t } = useTranslation();
  const [view, setView] = useState<"menu" | "lists" | "block">("menu");
  const [newList, setNewList] = useState("");

  // Each person opens on the main menu.
  useEffect(() => {
    if (person) {
      setView("menu");
      setNewList("");
    }
  }, [person]);

  const user = person?.user;
  const name = user ? personName(user) : "";
  const address = (user?.address || "").toLowerCase();
  const favorites = groups.find((g) => g.id === FAVORITES_GROUP_ID);
  const isFavorite = !!favorites?.members.includes(address);

  const act = (action: NetworkPersonAction) => {
    if (person) onAction(action, person);
  };

  const createList = () => {
    const clean = newList.trim();
    if (!clean || !address) return;
    onCreateList(clean, address);
    setNewList("");
  };

  return (
    <GlassModal visible={!!person} onClose={onClose} presentation="bottom" maxHeight="85%" scrollable>
      {user ? (
        <View className="pb-4">
          {/* Who this is about. */}
          <View className="flex-row items-center px-4 pt-2 pb-3">
            <Avatar uri={getAvatarUrl(user.avatarImageUrl)} size={36} name={name} />
            <View className="flex-1 ml-3">
              <View className="flex-row items-center">
                <Text className="text-white font-semibold text-[15px] flex-shrink" style={{ lineHeight: 20 }} numberOfLines={1}>{name}</Text>
                <PremiumMark address={user.address} size={15} style={{ height: 20, marginLeft: 3 }}>
                  <UserBadge user={user} size={15} lineHeight={20} />
                </PremiumMark>
              </View>
              {user.username ? (
                <Text className="text-theme-neutrals-400 text-[13px]" numberOfLines={1}>@{user.username}</Text>
              ) : null}
            </View>
            {view !== "menu" ? (
              <TouchableOpacity
                onPress={() => setView("menu")}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={t("profile.back")}
              >
                <Ionicons name="chevron-back" size={22} color="#fff" />
              </TouchableOpacity>
            ) : null}
          </View>

          {view === "menu" ? (
            <View>
              <Row icon="person-circle-outline" label={t("network.viewProfile")} onPress={() => act("profile")} />
              <Row icon="chatbubble-outline" label={t("network.message")} onPress={() => act("message")} />
              {isOwner ? (
                <>
                  <Row
                    icon="list-outline"
                    label={t("network.addToList")}
                    onPress={() => setView("lists")}
                    trailing={<Ionicons name="chevron-forward" size={18} color={MUTED} />}
                  />
                  <Row
                    icon={isFavorite ? "heart" : "heart-outline"}
                    label={isFavorite ? t("network.unfavorite") : t("network.favorite")}
                    onPress={() => act("favorite")}
                  />
                  {currentList && currentList.id !== FAVORITES_GROUP_ID ? (
                    <Row
                      icon="remove-circle-outline"
                      label={t("network.removeFromList", { list: currentList.name })}
                      onPress={() => act("removeFromList")}
                    />
                  ) : null}
                </>
              ) : null}
              <Row icon="volume-mute-outline" label={t("network.mute")} onPress={() => act("mute")} />
              {isFollowing ? (
                <Row icon="person-remove-outline" label={t("network.unfollow")} onPress={() => act("unfollow")} />
              ) : null}
              {isOwner && followsYou ? (
                <Row icon="exit-outline" label={t("network.removeFollower")} onPress={() => act("removeFollower")} />
              ) : null}
              <Row icon="flag-outline" label={t("network.report")} onPress={() => act("report")} />
              <Row icon="ban-outline" label={t("network.block")} onPress={() => setView("block")} danger />
            </View>
          ) : null}

          {view === "lists" ? (
            <View>
              {groups.map((group) => {
                const inList = group.members.includes(address);
                const label = group.id === FAVORITES_GROUP_ID ? t("network.favorites") : group.name;
                return (
                  <Row
                    key={group.id}
                    icon={group.id === FAVORITES_GROUP_ID ? "heart-outline" : "list-outline"}
                    label={label}
                    onPress={() => onToggleList(group.id, address)}
                    trailing={
                      <Ionicons
                        name={inList ? "checkmark-circle" : "ellipse-outline"}
                        size={22}
                        color={inList ? "#fff" : MUTED}
                      />
                    }
                  />
                );
              })}
              {groups.length < MAX_GROUPS ? (
                <View className="flex-row items-center px-4 pt-2" style={{ gap: 8 }}>
                  <View className="flex-1 bg-theme-neutrals-800/60 rounded-xl px-3 h-10 justify-center">
                    <TextInput
                      value={newList}
                      onChangeText={setNewList}
                      placeholder={t("network.newListName")}
                      placeholderTextColor={MUTED}
                      maxLength={MAX_GROUP_NAME}
                      returnKeyType="done"
                      onSubmitEditing={createList}
                      className="text-white text-[15px]"
                      style={FIELD_TEXT}
                    />
                  </View>
                  <TouchableOpacity
                    onPress={createList}
                    disabled={!newList.trim()}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    style={{ opacity: newList.trim() ? 1 : 0.45 }}
                  >
                    <View className="h-10 px-4 rounded-[10px] bg-white items-center justify-center">
                      <Text className="text-zinc-950 text-[14px] font-semibold">{t("network.createList")}</Text>
                    </View>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          ) : null}

          {view === "block" ? (
            <View className="px-4">
              <Text className="text-white text-[17px] font-semibold mb-1">{t("network.blockTitle", { name })}</Text>
              <Text className="text-theme-neutrals-400 text-[14px] leading-5 mb-4">{t("network.blockBody")}</Text>
              <View className="flex-row" style={{ gap: 8 }}>
                <TouchableOpacity className="flex-1" activeOpacity={0.85} onPress={() => setView("menu")} accessibilityRole="button">
                  <View className="h-[42px] rounded-[10px] bg-theme-neutrals-800 items-center justify-center">
                    <Text className="text-white text-[14px] font-semibold">{t("common.cancel")}</Text>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity className="flex-1" activeOpacity={0.85} onPress={() => act("block")} accessibilityRole="button">
                  <View className="h-[42px] rounded-[10px] items-center justify-center" style={{ backgroundColor: "rgba(239,68,68,0.16)" }}>
                    <Text className="text-[14px] font-semibold" style={{ color: DANGER }}>{t("network.block")}</Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
    </GlassModal>
  );
}
