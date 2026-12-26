/**
 * CommunityInviteScreen
 * =====================
 * The landing screen behind /app/communities/join/<code>. The preview RPC is
 * public — it answers for signed-out visitors too — so the screen renders the
 * community first and only asks for a wallet when the join button is pressed.
 *
 * previewCommunityInvite is a plain async call rather than a react-query hook,
 * so its loading/error state lives here in local state.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import { Image } from "expo-image";
import EntityCover from "../components/covers/EntityCover";
import { storageImageSource } from "../libs/cdnImage";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, ScenePane, useFlatPage } from "../components/page/PageKit";
import Icon from "../components/ui/Icon";
import { theme } from "../theme";
import { useAuthActions } from "../context/AuthContext";
import { useWalletAddress } from "../hooks/useCommunityAdmin";
import { previewCommunityInvite, joinCommunityViaInvite } from "../services/communities.service";
import { communityErrorMessage } from "../libs/community-permissions";
import { ScreenNames } from "../navigation/ScreenNames";
import { memberCountLabel } from "../libs/member-count";
import { toastError, toastSuccess } from "../libs/toast";
import type { CommunityInvitePreview } from "../types/community";
import CommunityDescription from "../components/Communities/CommunityDescription";
import { ButtonLoader } from "../components/DeHubLoader";
import SkeletonBlock from "../components/Feed/SkeletonBlock";
import { RouteBusyMark } from "../context/RouteBusyContext";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

const CommunityInviteScreen: React.FC = () => {
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const code: string = route.params?.code || "";
  const walletAddress = useWalletAddress();
  const { requireAuth } = useAuthActions();
  const flat = useFlatPage();

  const [preview, setPreview] = useState<CommunityInvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  // A real bad code comes back as data (is_valid: false), so a thrown preview
  // read is always a network or server failure. That gets a retry, not
  // "this invite link is not valid".
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [joining, setJoining] = useState(false);

  const walletRef = useRef(walletAddress);
  useEffect(() => {
    walletRef.current = walletAddress;
  }, [walletAddress]);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      if (!code) {
        setFailed(true);
        setLoading(false);
        return;
      }
      setLoading(true);
      setFailed(false);
      setLoadError(false);
      try {
        const result = await previewCommunityInvite(code);
        if (!cancelled) setPreview(result);
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [code, reloadKey]);

  // popTo returns to a Communities page already below this one, or replaces
  // this page, so back does not land on the dead invite again.
  const goToCommunities = useCallback(() => {
    navigation.popTo(ScreenNames.Communities);
  }, [navigation]);

  const handleJoin = useCallback(() => {
    if (!preview?.is_valid || joining) return;
    requireAuth(async () => {
      // requireAuth stores this closure and replays it after sign-in, so the
      // captured walletAddress is still the signed-out null at that point. This
      // is the primary path here — an invite link opened by a logged-out
      // visitor — so read it from the ref instead.
      const wallet = walletRef.current;
      if (!wallet) return;
      setJoining(true);
      try {
        await joinCommunityViaInvite(wallet, code);
        toastSuccess(
          preview.requires_approval
            ? t("communities.joinRequestSent", { defaultValue: "Request sent" })
            : t("communities.joined", { defaultValue: "Joined" }),
        );
        navigation.navigate(ScreenNames.CommunityDetail, { slug: preview.slug });
      } catch (error) {
        toastError(
          communityErrorMessage(
            error,
            t("communities.invite.joinFailed", { defaultValue: "Couldn't join" }),
          ),
        );
      } finally {
        setJoining(false);
      }
    });
  }, [preview, joining, requireAuth, code, navigation, t]);

  if (loading) {
    return (
      <View className="flex-1 bg-theme-neutrals-900">
        <ScreenHeader title={t("communities.title")} />
        <RouteBusyMark />
        <View accessible accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
          <SkeletonBlock style={styles.bannerWrap} />
          <SkeletonBlock style={styles.avatarShape} />
          <ScenePane style={flat ? undefined : styles.words}>
            <View style={styles.wordsShape}>
              <SkeletonBlock style={{ width: "52%", height: 20 }} />
              <SkeletonBlock style={{ width: "30%", height: 12 }} />
              <SkeletonBlock style={{ width: "88%", height: 12 }} />
            </View>
          </ScenePane>
        </View>
      </View>
    );
  }

  if (loadError) {
    return (
      <View className="flex-1 bg-theme-neutrals-900">
        <ScreenHeader title={t("communities.title")} />
        <PageEmpty
          icon="communities"
          title={t("common.somethingWentWrong")}
          action={<KitButton label={t("common.retry")} onPress={() => setReloadKey((k) => k + 1)} />}
        />
      </View>
    );
  }

  if (failed || !preview || !preview.is_valid) {
    const reason = preview?.reason || "not_found";
    const message =
      reason === "revoked"
        ? t("communities.invite.revoked", { defaultValue: "This invite link was revoked." })
        : reason === "expired"
          ? t("communities.invite.expired", { defaultValue: "This invite link has expired." })
          : reason === "exhausted"
            ? t("communities.invite.exhausted", {
                defaultValue: "This invite link has reached its member limit.",
              })
            : t("communities.invite.notFound", { defaultValue: "This invite link is not valid." });

    return (
      <View className="flex-1 bg-theme-neutrals-900">
        <ScreenHeader title={t("communities.title")} />
        <PageEmpty
          icon="communities"
          title={message}
          action={<KitButton variant="quiet" label={t("communities.backButton")} onPress={goToCommunities} />}
        />
      </View>
    );
  }

  const joinLabel = preview.requires_approval
    ? t("communities.invite.requestToJoin", { defaultValue: "Request to join" })
    : t("communities.join");

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <ScreenHeader title={preview.name || t("communities.title")} />
      <ScrollView className="flex-1" contentContainerStyle={{ paddingBottom: TAB_BAR_CONTENT_INSET + 24 }}>
        <View style={styles.bannerWrap}>
          {preview.banner_url ? (
            <Image source={storageImageSource(preview.banner_url, windowWidth)} style={styles.banner} contentFit="cover" />
          ) : (
            <EntityCover kind="community" source={{ id: code, title: preview.name }} variant="scene" />
          )}
          <View style={styles.avatarOverlay}>
            <View style={styles.avatarBox}>
              {preview.avatar_url ? (
                <Image
                  source={storageImageSource(preview.avatar_url, 72)}
                  style={styles.avatar}
                  contentFit="cover"
                />
              ) : (
                <Icon name="Users" size={28} color="#808089" />
              )}
            </View>
          </View>
        </View>

        <ScenePane style={flat ? undefined : styles.words}><View className="px-4 pt-12 pb-4">
          <Text className="text-white text-xl font-bold" numberOfLines={2}>
            {preview.name || t("communities.title")}
          </Text>
          <Text className="text-zinc-500 text-sm mt-1">
            {memberCountLabel(t, preview.member_count)}
          </Text>

          {!!preview.description && (
            <CommunityDescription text={preview.description} className="text-zinc-300 text-sm mt-3 leading-5" />
          )}

          <KitButton
            style={styles.join}
            label={joinLabel}
            icon={joining ? <ButtonLoader size={16} /> : undefined}
            onPress={handleJoin}
            disabled={joining}
          />

          {!!preview.requires_approval && (
            <Text className="text-zinc-500 text-xs mt-3">
              {t("communities.invite.approvalNote", {
                defaultValue: "An admin has to approve your request before you can join.",
              })}
            </Text>
          )}
        </View></ScenePane>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  // Above the words' pane, which the picture hangs over.
  bannerWrap: { height: 140, position: "relative", zIndex: 1 },
  words: { marginTop: 8 },
  banner: { width: "100%", height: "100%" },
  avatarOverlay: { position: "absolute", left: 16, bottom: -32 },
  avatarBox: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: theme.colors.neutrals[800],
    borderWidth: 3,
    borderColor: theme.colors.neutrals[900],
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatar: { width: "100%", height: "100%" },
  avatarShape: { position: "absolute", left: 16, top: 100, width: 72, height: 72, borderRadius: 12, zIndex: 2 },
  wordsShape: { paddingHorizontal: 16, paddingTop: 52, paddingBottom: 20, gap: 10 },
  join: { marginTop: 20 },
});

export default CommunityInviteScreen;
