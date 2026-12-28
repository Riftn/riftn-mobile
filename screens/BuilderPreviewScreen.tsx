/**
 * BuilderPreviewScreen — dehub.io/builder/preview/:id
 *
 * Native port of dehubweb's pages/app/BuilderPreviewPage.tsx: the public,
 * sign-in-free renderer for a Builder app. This is where a shared link lands.
 * The app loads from its own origin (<slug>.dhb.gg) once that answers;
 * private apps open only for their owner, through a signed address. Owners
 * get the conversation about the app under it (BuilderWorkshop), and a Manage
 * sheet (address, visibility, app store, versions).
 */
import React, { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Pressable, StyleSheet, View } from "react-native";
import { shareWithRef } from "../libs/shareRef";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../components/ScreenHeader";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import Icon from "../components/ui/Icon";
import { BuilderAppView } from "../components/Builder/BuilderParts";
import BuilderWorkshop, { useBuilderProject } from "../components/Builder/BuilderWorkshop";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import BuilderManageSheet from "../components/Builder/BuilderManageSheet";
import { openInApp } from "../libs/links.utils";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import { useUser } from "../context/AuthContext";
import {
  appHostReachable,
  builderApi,
  builderShareUrl,
  resolvePublicApp,
  type BuilderListing,
  type BuilderProject,
} from "../services/builder.service";
import LoadErrorState from "../components/ui/LoadErrorState";

export default function BuilderPreviewScreen() {
  const { t } = useTranslation();
  const { params } = useRoute<RouteProp<AppStackParamList, ScreenNames.BuilderPreview>>();
  const id = params.id;
  const user = useUser();
  const [nonce, setNonce] = useState(0);
  const [uri, setUri] = useState<string | null | undefined>(undefined);
  const [owned, setOwned] = useState<{ project: BuilderProject; listing: BuilderListing | null } | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [full, setFull] = useState(false);
  const keyboardOffset = useKeyboardOffset();
  const shareUrl = builderShareUrl(id);

  const load = useCallback(async () => {
    setFailed(false);
    const owner = user ? await builderApi.get(id).catch(() => null) : null;
    setOwned(owner);
    let next: string | null = null;
    if (owner?.project.slug) {
      const { url } = await builderApi.previewUrl(id).catch(() => ({ url: "" }));
      if (url && (await appHostReachable(url))) next = `${url}?v=${owner.project.version}`;
    } else {
      const app = await resolvePublicApp(id).catch(() => undefined);
      // No answer is not "there is no such app".
      if (app === undefined) return setFailed(true);
      if (app?.url && (await appHostReachable(app.url))) next = `${app.url}?v=${app.version}`;
    }
    setUri(next);
  }, [id, user]);

  useEffect(() => {
    void load();
  }, [load]);

  // The owner's copy is asked again while a build runs; a new version loads by itself.
  const { data: live } = useBuilderProject(id, !!owned);
  const project = live?.project ?? owned?.project;
  const version = live?.project.version;
  const shown = owned?.project.version;
  useEffect(() => {
    if (version !== undefined && shown !== undefined && version !== shown) void load();
  }, [version, shown, load]);
  const ready = !project || project.version > 0;

  const buttons = [
    ...(owned ? [{ key: "manage", icon: "Settings" as const, label: t("builder.manage.open"), run: () => setManageOpen(true) }] : []),
    { key: "reload", icon: "RefreshCw" as const, label: t("builder.reload"), run: () => setNonce((n) => n + 1) },
    ...(owned && ready ? [{ key: "full", icon: full ? ("Minimize2" as const) : ("Maximize2" as const), label: t(full ? "builder.backToChat" : "builder.fullScreen"), run: () => setFull(!full) }] : []),
    ...(owned ? [] : [{ key: "open", icon: "Compass" as const, label: t("builder.openInBrowser"), run: () => void openInApp(shareUrl) }]),
    {
      key: "share",
      icon: "Share2" as const,
      label: t("postOptions.share"),
      run: () => void shareWithRef({ message: `${t("builder.previewHint")}\n${shareUrl}`, url: shareUrl }).catch(() => {}),
    },
  ];

  return (
    <View className="flex-1 bg-theme-background">
      <ScreenHeader
        title={project ? (ready ? project.name : t("builder.newApp")) : t("builder.preview")}
        subtitle={project ? undefined : t("builder.previewHint")}
        rightContent={
          <View style={{ flexDirection: "row", gap: 14 }}>
            {buttons.map((b) => (
              <Pressable key={b.key} onPress={b.run} accessibilityRole="button" accessibilityLabel={b.label} hitSlop={8} style={{ padding: 4 }}>
                <Icon name={b.icon} size={19} color="#fff" />
              </Pressable>
            ))}
          </View>
        }
      />
      {/* No insets.bottom here: the root SafeAreaView in App.tsx already pays it. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" enabled={!!owned} keyboardVerticalOffset={keyboardOffset}>
      <View style={!project || full ? { flex: 1 } : styles.app}>
        {!ready ? <PageContentSkeleton section shape="article" count={2} /> : failed ? <LoadErrorState art="features" onRetry={load} /> : uri !== undefined && <BuilderAppView projectId={id} nonce={nonce} uri={uri} version={owned?.project.version} frame={!project || full ? undefined : styles.frame} />}
      </View>
      {project && !full && <BuilderWorkshop project={project} />}
      </KeyboardAvoidingView>
      {owned && (
        <BuilderManageSheet
          visible={manageOpen}
          onClose={() => setManageOpen(false)}
          project={owned.project}
          listing={owned.listing}
          onChanged={() => void load()}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  app: { height: "46%" },
  frame: { marginHorizontal: 12, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
});
