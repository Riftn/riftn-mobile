import DraggableSheet, { SheetScrollView } from "../ui/DraggableSheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AGENT_RECIPES } from "../../libs/editor/agentRecipes";
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
/**
 * AI chat for the editor: describe the change, the agent makes it. Same
 * wording and flow as the web's AI panel (dehubweb
 * src/components/editor/panels/AgentPanel.tsx); the screen owns the request
 * and applies the result as one undo step.
 */
import React, { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import CustomSwitch from "../ui/CustomSwitch";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../ui/Icon";
import { DeHubLoader } from "../DeHubLoader";
import { useKeyboard } from "../../hooks/useKeyboard";
import type { HighlightChatState } from "../../libs/editor/highlightChat";
import { shotTime } from "../../libs/editor/shots";
import type { GenerationDraft } from "../../libs/editor/generationDraft";
import type { ProjectSnapshot } from "../../libs/editor/types";
import AssemblyReview from "./AssemblyReview";
import SheetModal from "../ui/SheetModal";
import { DrawerSurface } from "../ui/SheetGlass";
import KeyboardSpace, { useKeyedHeight } from "../ui/KeyboardSpace";

export interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  applied?: number;
  generate?: GenerationDraft;
  error?: boolean;
  /** The project before this request ran, so the chat can restore it. */
  checkpoint?: ProjectSnapshot;
  rating?: "up" | "down";
}

interface Props {
  visible: boolean;
  entries: ChatEntry[];
  busy: boolean;
  onSend: (text: string, useVisual: boolean) => Promise<boolean>;
  /** Requests typed while the assistant works, sent in order. */
  queue?: string[];
  onQueue?: (text: string) => void;
  onUnqueue?: (index: number) => void;
  onStop?: () => void;
  onRestore?: (entry: ChatEntry) => void;
  onRate?: (id: string, rating: "up" | "down") => void;
  onRewrite?: (text: string) => Promise<string>;
  projectId: string;
  visualScope: string;
  onUndo: () => void;
  onClose: () => void;
  onClear: () => void;
  onOpenGenerator: (draft: GenerationDraft) => void;
  onGenerateContent?: () => void;
  assembly?: React.ComponentProps<typeof AssemblyReview>;
  highlights?: HighlightChatState;
  highlightSourceChanged?: boolean;
  onHighlightToggle?: (index: number) => void;
  onHighlightUndo?: () => void;
  onHighlightPreview?: (index: number) => void;
  onHighlightCreate?: () => void;
  onHighlightClose?: () => void;
}

export default function AgentSheet({ visible, entries, busy, onSend, queue = [], onQueue, onUnqueue, onStop, onRestore, onRate, onRewrite, onUndo, onClose, onClear, onOpenGenerator, onGenerateContent, assembly, highlights, highlightSourceChanged, onHighlightToggle, onHighlightUndo, onHighlightPreview, onHighlightCreate, onHighlightClose, visualScope, projectId }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { isVisible: kbUp } = useKeyboard();
  const keyed = useKeyedHeight(560, "maxHeight");
  const [draft, setDraft] = useSurfaceDraft("components/editor/AgentSheet.tsx:draft", "", projectId);
  const [visualConsent, setVisualConsent] = useState<string | null>(null);
  const useVisual = visualConsent === visualScope;
  useEffect(() => { setVisualConsent(null); }, [visible, visualScope]);
  const scroll = useRef<ScrollView>(null);

  useEffect(() => {
    const id = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(id);
  }, [entries.length, busy]);

  const [rewriting, setRewriting] = useState(false);
  const send = async (text: string) => {
    const v = text.trim();
    if (!v) return;
    if (busy) { if (onQueue) { onQueue(v); setDraft.complete(text, ""); } return; }
    if (await onSend(v, useVisual)) setDraft.complete(text, "");
  };
  const rewrite = async () => {
    if (!draft.trim() || rewriting || busy) return;
    setRewriting(true);
    try { if (onRewrite) setDraft(await onRewrite(draft.trim())); } catch { /* the screen reports it */ } finally { setRewriting(false); }
  };

  const suggestions = [
    t("editor.agent.suggestPoster"),
    t("editor.agent.suggestTitle"),
    t("editor.agent.suggestFilter"),
    t("editor.agent.suggestStory"),
    t("editor.highlights.chatSuggest"),
  ];

  return (
    <SheetModal visible={visible} onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
      {/* The modal window is edge-to-edge, so Android neither resizes it for
          the keyboard nor keeps it off the nav bar. The keyboard view fills the
          modal so its size never changes, and the sheet and its list shrink
          to keep the input above the keys. */}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <Pressable className="flex-1" onPress={onClose} accessibilityRole="button" accessibilityLabel={t("common.close")} />
        <DraggableSheet onPullClose={onClose} className="overflow-hidden rounded-t-[20px] px-4 pt-4" style={[{ flexShrink: 1, paddingBottom: kbUp && Platform.OS === "ios" ? 0 : insets.bottom }, keyed]}>
          <DrawerSurface />
          <View className="flex-row items-center mb-3" style={{ gap: 8 }}>
            <Icon name="Sparkles" size={18} color="#fff" />
            <Text className="flex-1 text-white text-base font-semibold">{t("editor.agent.introTitle")}</Text>
            {entries.length > 0 && (
              <Pressable onPress={() => { setVisualConsent(null); onClear(); }} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("editor.agent.clear")}>
                <Icon name="Trash2" size={18} color="#9ca3af" />
              </Pressable>
            )}
          </View>

          {onGenerateContent && <Pressable onPress={onGenerateContent} accessibilityRole="button"
            className="mb-3 self-start rounded-lg border border-white/15 px-3 py-2">
            <Text className="text-xs font-semibold text-white">{t('upload.generateContent', { defaultValue: 'Generate content' })}</Text>
          </Pressable>}
          <SheetScrollView ref={scroll} style={{ maxHeight: 360, flexShrink: 1 }} contentContainerStyle={{ gap: 8, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
            {entries.length === 0 && (
              <>
                <Text className="text-theme-neutrals-300 text-sm">{t("editor.agent.introBody")}</Text>
                {suggestions.map((s) => (
                  <Pressable key={s} onPress={() => send(s)} accessibilityRole="button" className="min-h-11 justify-center">
                    <Text className="text-white text-sm">{s}</Text>
                  </Pressable>
                ))}
                <Text className="mt-2 text-xs font-semibold text-white/55">{t("editor.agent.recipesTitle")}</Text>
                <View className="flex-row flex-wrap" style={{ gap: 8 }}>
                  {AGENT_RECIPES.map((id) => (
                    <Pressable key={id} onPress={() => send(t(`editor.agent.recipe.${id}.prompt`))} accessibilityRole="button"
                      accessibilityHint={t(`editor.agent.recipe.${id}.prompt`)}
                      className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2" style={{ width: "48%" }}>
                      <Text className="text-white text-xs font-semibold">{t(`editor.agent.recipe.${id}.label`)}</Text>
                      <Text className="mt-0.5 text-[10px] text-white/50" numberOfLines={2}>{t(`editor.agent.recipe.${id}.prompt`)}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
            {entries.map((e) => (
              <View key={e.id} className={e.role === "user" ? "items-end" : "items-start"}>
                <View
                  className={`rounded-2xl px-3 py-2 ${e.role === "user" ? "bg-white" : e.error ? "bg-red-500/15 border border-red-400/30" : "bg-white/10"}`}
                  style={{ maxWidth: "88%" }}
                >
                  <Text className={e.role === "user" ? "text-black text-sm" : "text-white text-sm"}>{e.content}</Text>
                  {e.role === "user" && e.checkpoint && !busy && onRestore && (
                    <Pressable onPress={() => onRestore(e)} accessibilityRole="button" accessibilityLabel={t("editor.agent.restoreHint")} className="flex-row items-center mt-1" style={{ gap: 4 }}>
                      <Icon name="History" size={12} color="rgba(0,0,0,0.55)" />
                      <Text className="text-xs font-medium" style={{ color: "rgba(0,0,0,0.55)" }}>{t("editor.agent.restore")}</Text>
                    </Pressable>
                  )}
                  {e.role === "assistant" && !e.error && onRate && (
                    <View className="flex-row items-center mt-1" style={{ gap: 6 }} accessibilityLabel={t("editor.agent.feedback")}>
                      {(["up", "down"] as const).map(rating => (
                        <Pressable key={rating} onPress={() => { onRate?.(e.id, rating); if (rating === "down" && e.rating !== "down" && !draft.trim()) setDraft(t("editor.agent.retryPrefix")); }} hitSlop={6}
                          accessibilityRole="button" accessibilityState={{ selected: e.rating === rating }} accessibilityLabel={t(rating === "up" ? "editor.agent.good" : "editor.agent.bad")}>
                          <Icon name={rating === "up" ? "ThumbsUp" : "ThumbsDown"} size={13} color={e.rating === rating ? "#fff" : "rgba(255,255,255,0.4)"} fill={e.rating === rating ? "#fff" : undefined} />
                        </Pressable>
                      ))}
                    </View>
                  )}
                  {e.generate && (
                    <Pressable onPress={() => { if (!busy && e.generate) onOpenGenerator(e.generate); }} disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy }} accessibilityLabel={t("editor.agent.openGenerator")} className="flex-row items-center self-start rounded-lg bg-white px-2 py-1 mt-2" style={{ gap: 4, opacity: busy ? 0.4 : 1 }}>
                      <Icon name="Wand" size={12} color="#000" />
                      <Text className="text-black text-xs">{t("editor.agent.openGenerator")}</Text>
                    </Pressable>
                  )}
                  {!!e.applied && (
                    <View className="flex-row items-center mt-1" style={{ gap: 8 }}>
                      <Text className="text-theme-neutrals-400 text-xs">{t("editor.agent.changes", { count: e.applied })}</Text>
                      <Pressable onPress={onUndo} accessibilityRole="button" className="flex-row items-center rounded-lg border border-white/20 px-2 py-0.5" style={{ gap: 4 }}>
                        <Icon name="RotateCcw" size={12} color="#fff" />
                        <Text className="text-white text-xs">{t("editor.agent.undo")}</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              </View>
            ))}
            {highlights?.clipId && <View className="border-t border-white/10 py-3" style={{ gap: 8 }}>
              <Text className="text-white text-sm font-medium">{t("editor.highlights.reviewTitle")}</Text>
              <Text className="text-theme-neutrals-300 text-xs">{t("editor.highlights.chatHint")}</Text>
              {highlightSourceChanged && <Text className="text-theme-neutrals-300 text-xs">{t("editor.highlights.changed")}</Text>}
              {highlights.progress && <Text accessibilityLiveRegion="polite" className="text-theme-neutrals-300 text-xs">{t(highlights.progress.stage === "download" ? "editor.captions.downloading" : highlights.progress.stage === "transcribe" ? "editor.captions.working" : highlights.progress.stage === "create" ? "common.loading" : "editor.highlights.ranking", { percent: Math.round(highlights.progress.fraction * 100) })}</Text>}
              {highlights.ranges?.map((range, index) => <View key={`${range.start}-${range.end}`} className="border-t border-white/10 pt-2" style={{ gap: 4 }}>
                <Pressable accessibilityRole="checkbox" accessibilityLabel={`${index + 1}: ${shotTime(range.start)}–${shotTime(range.end)}`} accessibilityState={{ checked: highlights.chosen.includes(index), disabled: busy || !!highlightSourceChanged }} disabled={busy || highlightSourceChanged} onPress={() => onHighlightToggle?.(index)} className="flex-row items-center" style={{ gap: 8 }}>
                  <Icon name={highlights.chosen.includes(index) ? "Check" : "Square"} size={16} color="#fff" />
                  <Text className="text-white text-xs">{index + 1}. {shotTime(range.start)}–{shotTime(range.end)}</Text>
                </Pressable>
                <Text className="text-theme-neutrals-300 text-xs" numberOfLines={3}>{range.text}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={t("editor.shots.preview")} disabled={busy || highlightSourceChanged} onPress={() => onHighlightPreview?.(index)}><Text className="text-white text-xs">{t("editor.shots.preview")}</Text></Pressable>
              </View>)}
              <View className="flex-row flex-wrap" style={{ gap: 8 }}>
                {highlights.undo && <Pressable accessibilityRole="button" disabled={busy || highlightSourceChanged} onPress={onHighlightUndo} className="rounded-lg border border-white/20 px-2 py-1"><Text className="text-theme-neutrals-300 text-xs">{t("editor.highlights.undoSelection")}</Text></Pressable>}
                {!!highlights.ranges?.length && <Pressable accessibilityRole="button" disabled={busy || highlightSourceChanged || !highlights.chosen.length} onPress={onHighlightCreate} className="rounded-lg bg-white px-2 py-1" style={{ opacity: busy || highlightSourceChanged || !highlights.chosen.length ? 0.4 : 1 }}><Text className="text-black text-xs">{t("editor.highlights.create")} ({highlights.chosen.length})</Text></Pressable>}
                <Pressable accessibilityRole="button" onPress={onHighlightClose} className="rounded-lg border border-white/20 px-2 py-1"><Text className="text-theme-neutrals-300 text-xs">{t(highlights.busy ? "common.cancel" : "editor.highlights.chatExit")}</Text></Pressable>
              </View>
            </View>}
            {assembly && <AssemblyReview {...assembly} />}
            {busy && (
              <View className="flex-row items-center" style={{ gap: 8 }}>
                <DeHubLoader size={20} />
                <Text className="text-theme-neutrals-300 text-sm">{t("editor.agent.working")}</Text>
              </View>
            )}
          </SheetScrollView>

          {!highlights?.ranges?.length && !assembly?.state.sourceId && <View style={{ gap: 4 }} className="mt-2 mb-1">
            <Text className="text-theme-neutrals-400 text-xs">{t("editor.highlights.title")}</Text>
            <View className="flex-row items-center" style={{ gap: 8 }}><Text className="flex-1 text-theme-neutrals-300 text-xs">{t("editor.highlights.visual")}</Text><CustomSwitch value={useVisual} onValueChange={enabled => setVisualConsent(enabled ? visualScope : null)} disabled={busy} accessibilityLabel={t("editor.highlights.visual")} /></View>
            {useVisual && <Text className="text-theme-neutrals-400 text-xs">{t("editor.highlights.visualPrivacy")}</Text>}
          </View>}
          {queue.length > 0 && <View className="mt-1" style={{ gap: 4 }}>
            <Text className="text-theme-neutrals-400 text-xs">{t("editor.agent.queued", { count: queue.length })}</Text>
            {queue.map((q, i) => (
              <View key={`${i}-${q}`} className="flex-row items-center rounded-lg border border-white/10 px-2 py-1" style={{ gap: 6 }}>
                <Text numberOfLines={1} className="flex-1 text-theme-neutrals-300 text-xs">{q}</Text>
                <Pressable onPress={() => onUnqueue?.(i)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("common.remove", { defaultValue: "Remove" })}><Icon name="X" size={12} color="rgba(255,255,255,0.5)" /></Pressable>
              </View>
            ))}
          </View>}
          <View className="flex-row items-end rounded-2xl bg-theme-background/40 border border-white/15 px-2 py-2 mb-4 mt-1" style={{ gap: 8 }}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={t(highlights?.ranges?.length ? "editor.highlights.reviewPlaceholder" : "editor.agent.placeholder")}
              placeholderTextColor="#6b7280"
              multiline
              className="flex-1 text-white px-1"
              style={{ maxHeight: 120, minHeight: 36, textAlignVertical: "top" }}
              accessibilityLabel={t(highlights?.ranges?.length ? "editor.highlights.reviewPlaceholder" : "editor.agent.placeholder")}
              maxLength={highlights?.ranges?.length ? 800 : undefined}
            />
            {onRewrite && <Pressable
              onPress={() => void rewrite()}
              disabled={busy || rewriting || !draft.trim()}
              accessibilityRole="button"
              accessibilityLabel={t("editor.agent.rewrite")}
              className="w-9 h-9 rounded-xl border border-white/20 items-center justify-center"
              style={{ opacity: busy || rewriting || !draft.trim() ? 0.4 : 1 }}
            >
              {rewriting ? <DeHubLoader size={16} /> : <Icon name="WandSparkles" size={16} color="#fff" />}
            </Pressable>}
            {busy && onStop && (
              <Pressable onPress={onStop} accessibilityRole="button" accessibilityLabel={t("editor.agent.stop")}
                className="w-9 h-9 rounded-xl border border-white/30 items-center justify-center">
                <Icon name="Square" size={14} color="#fff" fill="#fff" />
              </Pressable>
            )}
            <Pressable
              onPress={() => send(draft)}
              disabled={(busy && !onQueue) || !draft.trim()}
              accessibilityRole="button"
              accessibilityLabel={t(busy && onQueue ? "editor.agent.queue" : "editor.agent.send")}
              className="w-9 h-9 rounded-xl bg-white items-center justify-center"
              style={{ opacity: (busy && !onQueue) || !draft.trim() ? 0.4 : 1 }}
            >
              <Icon name="ArrowUp" size={18} color="#000" />
            </Pressable>
          </View>
          <KeyboardSpace />
        </DraggableSheet>
      </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </SheetModal>
  );
}
