/**
 * Builder, inside the @assistant DM. Native port of riftn-web
 * components/app/chat/BuilderSpaceSheet.tsx.
 *
 * Builds asked for in this chat start private: only their owner can open
 * them. This sheet lists them with where each one stands, opens one to try
 * it, and puts it on the Arcade ("Publish to Arcade") once its owner is happy.
 */
import React, { useCallback, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import PrimaryButton from "../ui/PrimaryButton";
import { toastError, toastSuccess } from "../../libs/toast";
import { useUser } from "../../context/AuthContext";
import { ScreenNames } from "../../navigation/ScreenNames";
import { builderApi, type BuilderProjectSummary } from "../../services/builder.service";
import { fetchBuildListings, publishToArcade, setBuildOnArcade } from "../../services/builder-arcade.service";
import PageContentSkeleton from '../common/PageContentSkeleton';

const BUSY = new Set(["queued", "generating", "publishing", "updating"]);

type BuildState = "building" | "failed" | "private" | "public" | "store" | "arcade";

function stateOf(project: BuilderProjectSummary, listing: { arcade: boolean } | undefined): BuildState {
  if (BUSY.has(project.status)) return "building";
  if (project.status === "error" && project.version < 1) return "failed";
  if (listing?.arcade) return "arcade";
  if (listing) return "store";
  return project.is_public ? "public" : "private";
}

const ink = { color: "#F4F4F5", fontSize: 15, fontWeight: "600" as const };
const dim = { color: "#A1A1AA", fontSize: 13, lineHeight: 18 };

export default function BuilderSpaceSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const user = useUser() as any;
  const wallet: string | null = (user?.walletAddress || user?.address || "").toLowerCase() || null;
  const [busyId, setBusyId] = useState<string | null>(null);

  const builds = useQuery({
    queryKey: ["builder-space", wallet],
    queryFn: async () => {
      const { projects } = await builderApi.list();
      const ids = projects.map((p) => p.miniapp_app_id).filter((id): id is string => !!id);
      const listings = await fetchBuildListings(ids).catch(() => ({} as Record<string, { slug: string; arcade: boolean }>));
      return { projects, listings };
    },
    enabled: visible && !!wallet,
    // A build in progress settles in a minute or two: keep the row honest.
    refetchInterval: (query: any) => (query.state.data?.projects?.some((p: BuilderProjectSummary) => BUSY.has(p.status)) ? 5_000 : false),
  });

  const run = useCallback(async (id: string, fn: () => Promise<unknown>, done: string) => {
    setBusyId(id);
    try {
      await fn();
      toastSuccess(done);
      // The two lists do not depend on each other: refresh them side by side,
      // so the button stops spinning after one round trip, not two.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["builder-space"] }),
        queryClient.invalidateQueries({ queryKey: ["arcade-builds"] }),
        queryClient.invalidateQueries({ queryKey: ["builder-showcase"] }),
      ]);
    } catch (e) {
      toastError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }, [queryClient]);

  const labels: Record<BuildState, string> = {
    building: t("builderSpace.state.building", "Building…"),
    failed: t("builderSpace.state.failed", "Didn't build"),
    private: t("builderSpace.state.private", "Private · only you"),
    public: t("builderSpace.state.public", "Public link"),
    store: t("builderSpace.state.store", "In the app store"),
    arcade: t("builderSpace.state.arcade", "On the Arcade"),
  };

  const projects = builds.data?.projects ?? [];
  const openPreview = (id: string) => {
    onClose();
    navigation.navigate(ScreenNames.BuilderPreview, { id });
  };

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" scrollable>
      <View style={{ padding: 20, gap: 16 }} testID="builder-space-sheet">
        <View style={{ gap: 4 }}>
          <Text style={{ color: "#F4F4F5", fontSize: 17, fontWeight: "700" }}>{t("builderSpace.title", "Builder")}</Text>
          <Text style={dim}>
            {t("builderSpace.intro", "Tell @assistant what to build in this chat. New builds stay private until you publish them.")}
          </Text>
        </View>

        {!wallet ? (
          <Text style={dim}>{t("builderSpace.signIn", "Sign in to see your builds.")}</Text>
        ) : builds.isLoading ? (
          <PageContentSkeleton section style={{ paddingHorizontal: 0, paddingTop: 12 }} />
        ) : builds.isError ? (
          <View style={{ gap: 8, alignItems: "flex-start" }}>
            <Text style={dim}>{t("builderSpace.loadError", "Couldn't load your builds.")}</Text>
            <PrimaryButton size="sm" neutral title={t("common.retry", "Retry")} onPress={() => void builds.refetch()} />
          </View>
        ) : projects.length === 0 ? (
          <View style={{ gap: 4 }}>
            <Text style={ink}>{t("builderSpace.emptyTitle", "No builds yet")}</Text>
            <Text style={dim}>{t("builderSpace.emptyHint", "Try \"build me a snake game\" in this chat.")}</Text>
          </View>
        ) : (
          <View>
            {projects.map((project, index) => {
              const listing = project.miniapp_app_id ? builds.data?.listings[project.miniapp_app_id] : undefined;
              const state = stateOf(project, listing);
              const ready = project.version > 0 && !BUSY.has(project.status);
              const pending = busyId === project.id;
              return (
                <View
                  key={project.id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    paddingVertical: 12,
                    borderTopWidth: index === 0 ? 0 : 1,
                    borderTopColor: "rgba(255,255,255,0.08)",
                  }}
                >
                  <Pressable
                    onPress={() => openPreview(project.id)}
                    accessibilityRole="button"
                    accessibilityLabel={project.name}
                    style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 }}
                  >
                    <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.06)", alignItems: "center", justifyContent: "center" }}>
                      <Text style={{ fontSize: 20 }}>{project.emoji || "✨"}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={ink} numberOfLines={1}>{project.name}</Text>
                      <Text style={dim} numberOfLines={1}>{labels[state]}</Text>
                    </View>
                  </Pressable>
                  <View style={{ alignItems: "flex-end" }}>
                  {state === "arcade" ? (
                    <PrimaryButton
                      size="sm"
                      neutral
                      title={t("builderSpace.unlist", "Unlist")}
                      loading={pending}
                      disabled={busyId !== null}
                      onPress={() => void run(project.id, () => setBuildOnArcade(project.id, wallet, false), t("builderSpace.removed", "Taken off the Arcade"))}
                    />
                  ) : (
                    <PrimaryButton
                      size="sm"
                      title={t("builderSpace.publish", "Publish to Arcade")}
                      loading={pending}
                      disabled={!ready || busyId !== null}
                      onPress={() => void run(project.id, () => publishToArcade(project.id, wallet), t("builderSpace.published", "On the Arcade now"))}
                    />
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("builderSpace.deleteNamed", "Delete {{name}}", { name: project.name })}
                    disabled={busyId !== null || state === "building"}
                    style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 12, opacity: busyId || state === "building" ? 0.4 : 1 }}
                    onPress={() => Alert.alert(
                      t("builderSpace.deleteTitle", "Permanently delete “{{name}}”?", { name: project.name || project.id }),
                      t("builderSpace.deleteWarning", "All versions, play counts and scores will be lost. This cannot be undone."),
                      [
                        { text: t("common.cancel", "Cancel"), style: "cancel" },
                        { text: t("builderSpace.deleteForever", "Delete permanently"), style: "destructive", onPress: () => {
                          void run(project.id, async () => {
                            const result = await builderApi.remove(project.id);
                            if (!result.ok || (await builderApi.list()).projects.some(row => row.id === project.id)) {
                              throw new Error(t("builderSpace.deleteFailed", "Deletion could not be verified."));
                            }
                          }, t("builderSpace.deleted", "Project deleted"));
                        } },
                      ],
                    )}
                  >
                    <Text style={{ color: "#FF8080", fontWeight: "600" }}>{t("common.delete", "Delete")}</Text>
                  </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        <View style={{ flexDirection: "row" }}>
          <PrimaryButton
            size="sm"
            neutral
            title={t("builderSpace.viewArcade", "View the Arcade")}
            onPress={() => { onClose(); navigation.navigate(ScreenNames.Arcade); }}
          />
        </View>
      </View>
    </GlassModal>
  );
}
