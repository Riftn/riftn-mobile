import { BuildActivity } from './BuildActivity';
import { useTranslation } from 'react-i18next';
import React, { useState } from "react";
import { Modal, Pressable, Share, ScrollView, Text, View, StyleSheet, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { clients, useClientTree } from "./useClientTree";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import Icon from "../components/ui/Icon";

export function ClientSource({ close }: { close: () => void }) {
  const { t } = useTranslation();
  const tree = useClientTree();
  const [people, setPeople] = useState(false);

  const { client, view, path } = tree;
  const insets = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" onRequestClose={people ? () => setPeople(false) : path.length ? tree.up : close}>
      <View style={{ flex: 1, backgroundColor: "#0d1117", paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <View style={s.row}>
          <Pressable accessibilityRole="button" onPress={close} hitSlop={10}><Text style={s.label}>‹ {t('nav.featureRequests')}</Text></Pressable>
          <Text accessibilityRole="header" style={s.title}>{t('nav.riftnGit')}</Text>
          <Pressable accessibilityRole="button" hitSlop={10}
            onPress={() => { void Share.share({ message: 'https://git.riftn.com/build' }).catch(() => {}); }}>
            <Text style={s.label}>{t('postOptions.share')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setPeople(value => !value)} hitSlop={8}>
            <Text style={s.label}>{people ? t('riftnDirectory.code') : t('explore.people')}</Text>
          </Pressable>
        </View>
        {people ? <ScrollView contentContainerStyle={{ paddingHorizontal: 12 }}><BuildActivity /></ScrollView> : <>
        <View style={s.row}>
          {clients.map(name => <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected: name === client }}
            onPress={() => tree.select(name)} hitSlop={8}>
            <Text style={name === client ? s.title : s.label}>{name}</Text>
          </Pressable>)}
        </View>
        {path.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={t('riftnDirectory.parent')} onPress={tree.up} style={s.row}>
          <Text style={s.label}>↑  {path.map(item => item.name).join(" / ")}</Text>
        </Pressable>}
        <ScrollView key={client + JSON.stringify(path)} contentContainerStyle={{ paddingBottom: 60 }}>
          {!path.length && client === "Xbox" && <View style={{ padding: 16, gap: 6 }}>
            <Text style={s.label}>{t('riftnDirectory.docs')}</Text>
          </View>}
          {view.error ? <Pressable accessibilityRole="button" onPress={tree.retry} style={s.row}><Text style={s.label}>{t('riftnDirectory.sourceError')}</Text></Pressable>
            : view.rows ? view.rows.map(row => <Pressable key={row.name} accessibilityRole="button" onPress={() => tree.open(row)} style={s.row}>
              <Text style={[s.label, { flex: 1, color: "white" }]}>{row.name}</Text>
              {row.type === "dir" ? <Icon name="ChevronRight" size={16} color="#a1a1aa" /> : <Text style={s.label}>{Math.ceil(row.size / 1024) + " KB"}</Text>}
            </Pressable>)
            : view.text !== undefined ? <ScrollView horizontal><Text selectable style={s.code}>{view.text}</Text></ScrollView>
            : <PageContentSkeleton section={false} shape="controls" count={6} style={{ paddingHorizontal: 16, paddingVertical: 12 }} />}
        </ScrollView>
        </>}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "#34343a" },
  label: { color: "#b5b5bf", fontSize: 14, lineHeight: 21 },
  title: { color: "white", fontWeight: "700", fontSize: 16 },
  code: { color: "#e4e4e7", fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace", padding: 16, fontSize: 12, lineHeight: 19 },
});
