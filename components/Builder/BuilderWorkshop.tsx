/**
 * The conversation about an app, under the app itself, for the person who made
 * it. Same as the site's BuilderWorkshop at phone width.
 */
import React, { useEffect, useRef } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import BuilderComposer from "./BuilderComposer";
import { ScenePane, useGutter } from "../page/PageKit";
import { useBuilderAsk } from "../../hooks/useBuilderAsk";
import { useSurfaceDraft } from "../../hooks/useSurfaceDraft";
import { BUILDER_BUSY, builderApi, readBuilderAnswer, type BuilderProject } from "../../services/builder.service";

/** The owner's project, asked again while a build or a change runs (a minute or two). */
export function useBuilderProject(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ["builder-project", id],
    queryFn: () => builderApi.get(id),
    enabled,
    retry: false,
    refetchInterval: (query) => (BUILDER_BUSY.has(query.state.data?.project.status ?? "") ? 4_000 : false),
  });
}

export default function BuilderWorkshop({ project }: { project: BuilderProject }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data } = useBuilderProject(project.id, true);
  const [text, setText] = useSurfaceDraft(`builder-workshop:${project.id}`, "");
  const { ask, sending, topUpSheet } = useBuilderAsk();
  const talk = useRef<ScrollView>(null);
  const gutter = useGutter();
  const busy = BUILDER_BUSY.has(project.status);
  const messages = (data?.messages ?? []).filter((m) => m.role !== "log");

  useEffect(() => {
    if (!busy) void queryClient.invalidateQueries({ queryKey: ["builder-mine"] });
  }, [busy, queryClient]);

  const send = (content: string, model?: string) =>
    void ask(async () => {
      await builderApi.send(project.id, content, model);
      setText.complete(content, "");
      await queryClient.invalidateQueries({ queryKey: ["builder-project", project.id] });
    });

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={talk}
        style={{ flex: 1 }}
        contentContainerStyle={[styles.talk, { paddingHorizontal: gutter }]}
        keyboardShouldPersistTaps="handled"
        // The newest line stays in view.
        onContentSizeChange={() => talk.current?.scrollToEnd({ animated: false })}
      >
        <ScenePane style={styles.lines} gutter={12}>
        {messages.map((m) => {
          if (m.role === "user") return <View key={m.id} style={styles.mine}><Text style={styles.words}>{m.content}</Text></View>;
          const answer = readBuilderAnswer(m.content);
          return (
            <View key={m.id} style={styles.theirs}>
              <Text style={styles.words}>{answer.failed ? t("builder.buildFailed") : answer.text || t("builder.done")}</Text>
              {answer.cost ? <Text style={styles.cost}>{answer.cost}</Text> : null}
            </View>
          );
        })}
        {busy && <Text accessibilityLiveRegion="polite" style={styles.waiting}>{t(project.version > 0 ? "builder.updating" : "builder.building")}</Text>}
        </ScenePane>
      </ScrollView>
      <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
        <BuilderComposer
          value={text}
          onChange={setText}
          onSend={send}
          placeholder={t("builder.changeSomething")}
          action={t("dm.send")}
          sending={sending}
          disabled={busy}
        />
      </View>
      {topUpSheet}
    </View>
  );
}

const styles = StyleSheet.create({
  talk: { paddingVertical: 14 },
  lines: { gap: 12 },
  mine: { alignSelf: "flex-end", maxWidth: "85%", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "rgba(255,255,255,0.1)" },
  theirs: { maxWidth: "92%" },
  words: { color: "#fff", fontSize: 14, lineHeight: 20 },
  cost: { color: "#a1a1aa", fontSize: 12, lineHeight: 17, marginTop: 2 },
  waiting: { color: "#a1a1aa", fontSize: 14, lineHeight: 20 },
});
