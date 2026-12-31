/**
 * Where a list's invite link opens: who asks, what joining means, and the
 * choice. The same link lets you leave again.
 */
import React from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Avatar from "../components/common/Avatar";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { ButtonLoader } from "../components/DeHubLoader";
import { ListTile } from "../components/Follow/ListManageViews";
import { KitButton, PageEmpty, ScenePane, useFlatPage } from "../components/page/PageKit";
import ScreenHeader from "../components/ScreenHeader";
import Icon from "../components/ui/Icon";
import LoadErrorState from "../components/ui/LoadErrorState";
import { useAuthActions } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { useWalletAddress } from "../hooks/useCommunityAdmin";
import { storageImageSource } from "../libs/cdnImage";
import { sanitiseListLooks } from "../libs/follow-group-looks";
import { getAvatarUrl } from "../libs/misc";
import { toastError, toastSuccess } from "../libs/toast";
import { ScreenNames } from "../navigation/ScreenNames";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import { answerListInvite, getListInvite, type ListInvitePage } from "../services/list-invites.service";

const isGone = (error: unknown) => (error as { status?: number } | null)?.status === 404;

export default function ListInviteScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { token = "" } = (useRoute().params ?? {}) as { token?: string };
  const me = useWalletAddress();
  const { requireAuth } = useAuthActions();
  const { showUserProfile } = useUserProfileSheet();
  const flat = useFlatPage();
  const queryClient = useQueryClient();
  const key = ["list-invite", token, me?.toLowerCase()];
  const invite = useQuery({ queryKey: key, queryFn: () => getListInvite(token), retry: (n, error) => n < 1 && !isGone(error) });
  const answer = useMutation({
    mutationFn: (yes: boolean) => answerListInvite(token, yes),
    // Signing in on the way changes who the page is read for.
    onSuccess: ({ joined }) => {
      queryClient.setQueryData<ListInvitePage>(key, (page) => page && { ...page, joined });
      void queryClient.invalidateQueries({ queryKey: ["list-invite", token] });
      if (!joined) toastSuccess(t("network.invite.left"));
    },
    onError: (error: any) => { toastError(error?.message || t("common.somethingWentWrong")); if (isGone(error)) void invite.refetch(); },
  });

  const page = invite.data;
  const frame = (children: React.ReactNode) => (
    <View className="flex-1 bg-theme-neutrals-900">
      <ScreenHeader title={t("network.invite.pageTitle")} />
      {children}
    </View>
  );
  if (!page || (page.closed && !page.joined)) {
    if (page || isGone(invite.error)) return frame(<PageEmpty icon="accounts" title={t("network.invite.gone")} body={t("network.invite.goneHint")} />);
    if (invite.isError) return frame(<LoadErrorState art="accounts" onRetry={() => void invite.refetch()} />);
    return frame(<PageContentSkeleton section count={3} />);
  }

  // Colour, icon and cover come from someone else: only the known ones are drawn.
  const look = sanitiseListLooks({ list: page }).list;
  const { owner } = page;
  const name = owner.displayName || owner.username || t("liveOverlay.someone", { defaultValue: "Someone" });
  const busy = answer.isPending ? <ButtonLoader size={16} /> : undefined;
  return frame(
    <ScrollView className="flex-1" contentContainerStyle={{ paddingBottom: TAB_BAR_CONTENT_INSET + 24 }}>
      {look?.cover ? <Image source={storageImageSource(look.cover, 400)} style={{ width: "100%", height: 120 }} contentFit="cover" /> : null}
      <ScenePane style={flat ? undefined : { marginTop: 8 }}>
        <View className="p-4" style={{ gap: 16 }}>
          <TouchableOpacity onPress={() => showUserProfile(owner.address)} accessibilityRole="button" className="flex-row items-center" style={{ gap: 12 }}>
            <Avatar uri={getAvatarUrl(owner.avatarImageUrl)} size={48} name={name} />
            <View className="flex-1">
              <Text className="text-white text-[15px] leading-5">{t("network.invite.asks", { name })}</Text>
              {owner.username ? <Text className="text-theme-neutrals-400 text-[13px]" numberOfLines={1}>@{owner.username.replace(/^@/, "")}</Text> : null}
            </View>
          </TouchableOpacity>
          <View className="flex-row items-center" style={{ gap: 12 }}>
            <ListTile id="invite" look={look && { ...look, cover: undefined }} />
            <Text accessibilityRole="header" className="flex-1 text-white text-[20px] font-semibold leading-7">{page.title}</Text>
          </View>
          <View style={{ gap: 8 }}>
            {(["means1", "means2", "means3"] as const).map((line) => (
              <View key={line} className="flex-row" style={{ gap: 8 }}>
                <View style={{ marginTop: 2 }}><Icon name="Check" size={16} color="#fff" /></View>
                <Text className="flex-1 text-white text-[14px] leading-5">{t(`network.invite.${line}`, { name })}</Text>
              </View>
            ))}
          </View>
          {page.mine ? (
            <KitButton label={t("network.invite.own")} onPress={() => navigation.navigate(ScreenNames.FollowList, { address: me, initialTab: "lists", isOwnProfile: true })} />
          ) : page.joined ? (
            <View className="flex-row items-center" style={{ gap: 12 }}>
              <Text className="flex-1 text-white text-[15px] font-semibold">{t("network.invite.on")}</Text>
              <KitButton variant="quiet" label={t("network.invite.leave")} icon={busy} disabled={answer.isPending} onPress={() => answer.mutate(false)} />
            </View>
          ) : (
            <KitButton label={t("network.invite.join")} icon={busy} disabled={answer.isPending} onPress={() => requireAuth(() => answer.mutate(true))} />
          )}
        </View>
      </ScenePane>
    </ScrollView>,
  );
}
