import { BuildActivity } from './BuildActivity';
import { useTranslation } from 'react-i18next';
import React, { useState } from "react";
import { Modal, Pressable, Share, ScrollView, Text, View, StyleSheet, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { clients, useClientTree } from "./useClientTree";
import ScreenHeader from "../components/ScreenHeader";
import { HeaderButton } from "../components/Books/BookParts";
import { KitButton, PageEmpty, PageTabs, ScenePane, useGutter, useKitColors } from "../components/page/PageKit";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import PageSafeArea from "../components/common/PageSafeArea";
import LoadErrorState from "../components/ui/LoadErrorState";
import ThemeSurface from "../components/ui/ThemeSurface";
import Icon from "../components/ui/Icon";

const TABS = clients.map((id) => ({ id, label: id }));

/** Riftn Git: the public code of each app, and the people who built it. */
export function ClientSource({ close }: { close: () => void }) {
  const gutter = useGutter();
  const { t } = useTranslation();
  const c = useKitColors();
  const tree = useClientTree();
  const [people, setPeople] = useState(false);

  // A new iOS modal can report zero on its first frame. Apply the live parent insets once.
  const { top, bottom, left, right } = useSafeAreaInsets();
  const Frame = Platform.OS === "ios" ? View : PageSafeArea;
  const frameProps = Platform.OS === "ios"
    ? { style: { flex: 1, paddingTop: top, paddingBottom: bottom, paddingLeft: left, paddingRight: right } }
    : { above: true };

  const { client, view, path } = tree;
  // One step back at a time: the people, then up a folder, then out.
  const back = people ? () => setPeople(false) : path.length ? tree.up : close;
  const line = { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.hairline };
  return (
    <Modal visible animationType="slide" onRequestClose={back}>
      <ThemeSurface page />
      <Frame {...frameProps}>
        <ScreenHeader
          title={people ? t('explore.people') : path.length ? path[path.length - 1].name : t('nav.riftnGit')}
          onBackPress={back}
          rightContent={
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <HeaderButton label={t('explore.people')} active={people} onPress={() => setPeople(value => !value)} icon={<Icon name="Users" size={18} color="#FFFFFF" />} />
              <HeaderButton label={t('postOptions.share')} onPress={() => { void Share.share({ message: 'https://git.riftn.com/build' }).catch(() => {}); }} icon={<Icon name="Share2" size={18} color="#FFFFFF" />} />
            </View>
          }
        />
        {people ? <ScrollView contentContainerStyle={{ paddingTop: 4, paddingBottom: 32 }}><BuildActivity /></ScrollView> : <>
          <View><PageTabs tabs={TABS} value={client} onChange={tree.select} /></View>
          <ScrollView key={client + JSON.stringify(path)} contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 8, paddingBottom: 32 }}>
            {view.error ? <LoadErrorState art="features" gutter={12} onRetry={tree.retry} />
              : view.rows?.length === 0 ? (
                <PageEmpty
                  icon="files"
                  title={t('savedFolders.emptyFolder')}
                  action={<KitButton fit style={{ minHeight: 44, minWidth: 44 }} label={t('common.retry')} onPress={tree.retry} />}
                  gutter={12}
                />
              )
              : view.rows ? <ScenePane gutter={12}>
                {view.rows.map((row, i) => <Pressable key={row.name} accessibilityRole="button" onPress={() => tree.open(row)}
                  style={({ pressed }) => [s.row, i < view.rows!.length - 1 && line, pressed && { opacity: 0.85 }]}>
                  <Icon name={row.type === "dir" ? "Folder" : "FileText"} size={16} color="#a1a1aa" />
                  <Text style={s.name}>{row.name}</Text>
                  {tree.docsOnly ? <Text style={[s.note, { maxWidth: "55%" }]}>{t('riftnDirectory.docs')}</Text>
                    : row.type === "dir" ? <Icon name="ChevronRight" size={16} color="#a1a1aa" /> : row.size > 0 ? <Text style={s.note}>{Math.ceil(row.size / 1024) + " KB"}</Text> : null}
                </Pressable>)}
              </ScenePane>
              : view.blocked ? <ScenePane gutter={12}><Text style={[s.note, s.docs]}>{t('viralTemplates.previewUnavailable')}</Text></ScenePane>
              : view.text !== undefined ? <ScenePane gutter={12}><ScrollView horizontal><Text selectable style={s.code}>{view.text}</Text></ScrollView></ScenePane>
              : path[path.length - 1]?.type === 'file'
                ? <PageContentSkeleton section={false} shape="article" count={2} style={{ paddingHorizontal: 4, paddingVertical: 12 }} />
                : <PageContentSkeleton section={false} shape="controls" count={6} style={{ paddingHorizontal: 4, paddingVertical: 12 }} />}
          </ScrollView>
        </>}
      </Frame>
    </Modal>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingVertical: 10 },
  name: { flex: 1, color: "#FFFFFF", fontSize: 14, lineHeight: 20, fontWeight: "500" },
  note: { color: "#b5b5bf", fontSize: 13, lineHeight: 18 },
  docs: { paddingVertical: 10 },
  code: { color: "#e4e4e7", fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace", paddingVertical: 12, fontSize: 12, lineHeight: 19 },
});
