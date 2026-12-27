import { TAB_BAR_PAGE_END } from "../navigation/tabBarPageEnd";
import LoadErrorState from "../components/ui/LoadErrorState";
import { personName } from "../libs/person-name";
import { linkWords } from "../libs/link-words";
import { useTranslation as _useCopy } from 'react-i18next';
import SmartImage from "../components/common/SmartImage";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
} from "react-native";

import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useRoute, useNavigation } from "@react-navigation/native";
import ScreenHeader from "../components/ScreenHeader";
import { ScenePane, usePageTop } from "../components/page/PageKit";
import ConfirmModal from "../components/common/ConfirmModal";
import Avatar from "../components/common/Avatar";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import {
  getLiveChatRoom,
  unbanUser as unbanUserApi,
} from "../services/livechat.service";
import type { LiveChatRoom, LiveChatUser } from "../services/livechat.service";
import { getAvatarUrl, getBadgeUrlFor } from "../libs/misc";
import { getAccountSummaries } from "../services/user.service";
import { DhbCoin } from "../components/common/DhbCoin";
import { IS_APP_STORE_BUILD } from "../config/storefront";
import { PersonName } from "../components/common/PersonName";

import { formatCount } from '../libs/format-count';
import { holdPerson } from "../libs/item-menu";
import NameBadge from "../components/common/NameBadge";
/* ─── Types ─────────────────────────────────────────────────── */

interface RouteParams {
  room?: LiveChatRoom;
  isModerator?: boolean;
  onlineCount?: number;
  participants?: LiveChatUser[];
}

/* ─── Section Header ────────────────────────────────────────── */

const styles = StyleSheet.create({ group: { paddingTop: 24 } });

const SectionHeader: React.FC<{ title: string }> = ({ title }) => (
  <Text className="text-white text-base font-semibold px-4 pb-1">{title}</Text>
);

/* ─── User Row ─────────────────────────────────────────────── */

const UserRow: React.FC<{
  user: LiveChatUser;
  trailing?: React.ReactNode;
  onPress?: () => void;
}> = ({ user, trailing, onPress }) => {
  const { t } = useTranslation();
  const avatarUrl = getAvatarUrl(user.avatarUrl || "");
  const displayName = personName(user);
  const badgeImg = getBadgeUrlFor(user);

  return (
    <TouchableOpacity
      onPress={onPress}
      onLongPress={onPress ? () => holdPerson({ ...user, avatarImageUrl: user.avatarUrl }, onPress) : undefined}
      activeOpacity={onPress ? 0.6 : 1}
      className="flex-row items-center px-4 py-3 gap-3"
    >
      <Avatar uri={avatarUrl} size={36} name={displayName} />
      <View className="flex-1">
        <View className="flex-row items-center gap-1.5">
          <Text className="text-white text-sm font-medium" numberOfLines={1}>
            {displayName}
          </Text>
          <NameBadge address={user.address} badge={badgeImg} size={14} lineHeight={20} rowGap={6} />
          {user.isModerator && (
            <View className="bg-white/10 rounded px-1.5 py-0.5">
              <Text className="text-theme-neutrals-200 text-[10px] font-bold">{t("liveChat.modBadge")}</Text>
            </View>
          )}
        </View>
        {user.username && user.displayName && user.username !== user.displayName && (
          <Text className="text-white/30 text-xs">@{user.username}</Text>
        )}
      </View>
      {trailing}
    </TouchableOpacity>
  );
};

/* ─── Info Row ─────────────────────────────────────────────── */

const InfoRow: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <View className="flex-row items-center justify-between px-4 gap-3" style={{ minHeight: 44 }}>
    <Text className="text-theme-neutrals-400 text-sm">{label}</Text>
    <Text className="text-white text-sm font-medium">{value}</Text>
  </View>
);

/* ─── Main Screen ───────────────────────────────────────────── */

const LiveChatInfoScreen: React.FC = () => {
  const pageTop = usePageTop();
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const route = useRoute<any>();
  const navigation = useNavigation();
  const { showUserProfile } = useUserProfileSheet();

  const params: RouteParams = route.params || {};
  const passedRoom = params.room;
  const passedIsMod = params.isModerator ?? false;
  const passedOnlineCount = params.onlineCount ?? 0;

  const [room, setRoom] = useState<LiveChatRoom | null>(passedRoom || null);
  const [loading, setLoading] = useState(!passedRoom);
  const [refreshing, setRefreshing] = useState(false);

  // Resolved user profiles for moderators & banned users
  const [modProfiles, setModProfiles] = useState<LiveChatUser[]>([]);
  const [bannedProfiles, setBannedProfiles] = useState<LiveChatUser[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [profilesFailed, setProfilesFailed] = useState(false);

  const [confirmModal, setConfirmModal] = useState<{
    visible: boolean;
    title: string;
    description?: string;
    confirmText: string;
    confirmKind: "primary" | "danger" | "neutral";
    onConfirm: () => void;
  }>({ visible: false, title: "", confirmText: _copy("copy.565339bc4d33", { defaultValue: "OK" }), confirmKind: "primary", onConfirm: () => {} });

  const showConfirm = useCallback(
    (opts: {
      title: string;
      description?: string;
      confirmText: string;
      confirmKind?: "primary" | "danger" | "neutral";
      onConfirm: () => void;
    }) => {
      setConfirmModal({
        visible: true,
        title: opts.title,
        description: opts.description,
        confirmText: opts.confirmText,
        confirmKind: opts.confirmKind || "primary",
        onConfirm: opts.onConfirm,
      });
    },
    [],
  );

  const dismissConfirm = useCallback(() => {
    setConfirmModal((prev) => ({ ...prev, visible: false }));
  }, []);

  const fetchRoom = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      const r = await getLiveChatRoom();
      setRoom(r);
    } catch (e) {
      console.error("[LiveChatInfo] fetchRoom error:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Resolve user profiles from address arrays
  const resolveProfiles = useCallback(async (currentRoom: LiveChatRoom) => {
    setProfilesLoading(true);
    setProfilesFailed(false);
    try {
      const modAddresses = currentRoom.moderators || [];
      const bannedAddresses = currentRoom.bannedUsers || [];
      const summaries = await getAccountSummaries([...modAddresses, ...bannedAddresses]);
      const byAddress = new Map(summaries.map(profile => [profile.address.toLowerCase(), profile] as const));
      const toLiveUser = (address: string): LiveChatUser => {
        const profile = byAddress.get(address.toLowerCase());
        return {
          address,
          username: profile?.username || undefined,
          displayName: profile?.displayName || undefined,
          avatarUrl: profile?.avatarImageUrl || undefined,
          badgeBalance: profile?.badgeBalance ?? 0,
        };
      };
      const mods = modAddresses.map(toLiveUser);
      const banned = bannedAddresses.map(toLiveUser);
      setModProfiles(mods);
      setBannedProfiles(banned);
    } catch (e) {
      console.error("[LiveChatInfo] resolveProfiles error:", e);
      setProfilesFailed(true);
    } finally {
      setProfilesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!passedRoom) fetchRoom();
  }, [passedRoom, fetchRoom]);

  useEffect(() => {
    if (room) resolveProfiles(room);
  }, [room, resolveProfiles]);

  const handleRefresh = useCallback(() => {
    fetchRoom(true);
  }, [fetchRoom]);

  const handleUnban = useCallback(
    (user: LiveChatUser) => {
      const name = personName(user, t("liveChat.thisUser"));
      showConfirm({
        title: t("liveChat.unbanConfirm", { name }),
        confirmText: t("liveChat.unban"),
        confirmKind: "primary",
        onConfirm: async () => {
          dismissConfirm();
          try {
            await unbanUserApi(user.address);
            // Remove from local state
            setBannedProfiles((prev) => prev.filter((u) => u.address !== user.address));
            setRoom((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                bannedUsers: prev.bannedUsers.filter(
                  (a) => a.toLowerCase() !== user.address.toLowerCase(),
                ),
              };
            });
          } catch (e) {
            showConfirm({
              title: t("toasts.error"),
              description: t("liveChat.unbanFailed"),
              confirmText: t("common.ok"),
              onConfirm: dismissConfirm,
            });
          }
        },
      });
    },
    [showConfirm, dismissConfirm, t],
  );

  const handleUserPress = useCallback(
    (address: string) => {
      if (address) showUserProfile(address);
    },
    [showUserProfile],
  );

  const online = passedOnlineCount || room?.onlineCount || 0;

  if (loading) {
    return (
      <View className="flex-1 bg-theme-background">
        <ScreenHeader appearance="island" title={t("screens.chatInfo")} />
        <PageContentSkeleton count={6} />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-theme-background">
      <ScreenHeader appearance="island" title={t("screens.chatInfo")} />

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingTop: pageTop, paddingBottom: TAB_BAR_PAGE_END }}
        refreshControl={
          <DeHubRefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#FFFFFF" />
        }
      >
        <ScenePane edge rows openStyle={{ paddingTop: 16 }}>
        <View className="px-4 pb-2">
          <Text className="text-white text-lg font-semibold">{room?.name || t("publicChat.title")}</Text>
          {room?.description ? (
            <Text className="text-theme-neutrals-400 text-sm mt-1">{room.description}</Text>
          ) : null}
        </View>

        {online > 0 && <InfoRow label={t("liveChat.onlineLabel")} value={formatCount(online)} />}
        {!!room?.messageCount && <InfoRow label={t("liveChat.totalMessages")} value={formatCount(room.messageCount)} />}
        <InfoRow
          label={t("liveChat.slowMode")}
          value={room?.slowMode ? t("liveChat.cooldownSeconds", { seconds: room.slowModeSeconds }) : t("subtitles.off")}
        />
        {/* A token stake that unlocks the room: not shown in the App Store build. */}
        {!IS_APP_STORE_BUILD && !!room?.minStakeRequired && room.minStakeRequired > 0 && (
          <InfoRow
            label={t("liveChat.minStakeRequired")}
            value={<>{room.minStakeRequired.toLocaleString()} <DhbCoin size={14} /></>}
          />
        )}
        </ScenePane>

        {room?.pinnedMessages && room.pinnedMessages.length > 0 && (
          <ScenePane edge rows openStyle={styles.group}>
            <SectionHeader title={t("screens.pinnedMessages")} />
            <View>
              {room.pinnedMessages.map((msg, idx) => (
                <React.Fragment key={msg._id || (msg as any).id || `pin-${idx}`}>
                  {idx > 0 && <View className="h-px bg-white/5 mx-4" />}
                  <View className="px-4 py-3">
                    <View className="flex-row items-center gap-2 mb-1">
                      <MaterialCommunityIcons
                        name="pin"
                        size={12}
                        color="rgba(255,255,255,0.3)"
                        style={{ transform: [{ rotate: "45deg" }] }}
                      />
                      <Text className="text-white/40 text-[11px]">
                        <PersonName address={msg.senderAddress} person={msg.sender} />
                      </Text>
                    </View>
                    <Text className="text-white/70 text-sm" numberOfLines={2}>
                      {linkWords(msg.content || "") || (msg.gif ? "GIF" : msg.media?.length ? t("settings.media") : "")}
                    </Text>
                  </View>
                </React.Fragment>
              ))}
            </View>
          </ScenePane>
        )}

        <ScenePane edge openStyle={styles.group}>
        <SectionHeader title={t("screens.moderators")} />
        <View>
          {profilesLoading && modProfiles.length === 0 ? (
            <PageContentSkeleton section count={2} style={{ paddingVertical: 12 }} />
          ) : profilesFailed && modProfiles.length === 0 ? (
            <LoadErrorState compact onRetry={() => room && resolveProfiles(room)} />
          ) : modProfiles.length === 0 ? (
            <View className="px-4 py-3">
              <Text className="text-theme-neutrals-400 text-sm">{t("liveChat.noModerators")}</Text>
            </View>
          ) : (
            modProfiles.map((u, idx) => (
              <React.Fragment key={u.address || `mod-${idx}`}>
                {idx > 0 && <View className="h-px bg-white/5 mx-4" />}
                <UserRow user={u} onPress={() => handleUserPress(u.address)} />
              </React.Fragment>
            ))
          )}
        </View>
        </ScenePane>

        {passedIsMod && (
          <ScenePane edge openStyle={styles.group}>
            <SectionHeader title={t("screens.bannedUsers")} />
            <View>
              {profilesLoading && bannedProfiles.length === 0 ? (
                <PageContentSkeleton section count={2} style={{ paddingVertical: 12 }} />
              ) : bannedProfiles.length === 0 ? (
                <View className="px-4 py-3">
                  <Text className="text-theme-neutrals-400 text-sm">{t("liveChat.noBannedUsers")}</Text>
                </View>
              ) : (
                bannedProfiles.map((u, idx) => (
                  <React.Fragment key={u.address || `ban-${idx}`}>
                    {idx > 0 && <View className="h-px bg-white/5 mx-4" />}
                    <UserRow
                      user={u}
                      onPress={() => handleUserPress(u.address)}
                      trailing={
                        <TouchableOpacity
                          onPress={() => handleUnban(u)}
                          activeOpacity={0.6}
                          className="bg-white/10 rounded-lg px-3 py-1.5"
                        >
                          <Text className="text-white text-xs font-medium">{t("liveChat.unban")}</Text>
                        </TouchableOpacity>
                      }
                    />
                  </React.Fragment>
                ))
              )}
            </View>
          </ScenePane>
        )}

        <View className="h-10" />
      </ScrollView>

      <ConfirmModal
        visible={confirmModal.visible}
        title={confirmModal.title}
        description={confirmModal.description}
        confirmText={confirmModal.confirmText}
        confirmKind={confirmModal.confirmKind}
        onConfirm={confirmModal.onConfirm}
        onCancel={dismissConfirm}
      />
      <DeHubRefreshMark refreshing={refreshing} />
    </View>
  );
};

export default LiveChatInfoScreen;
