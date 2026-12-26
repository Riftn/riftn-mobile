import { useDraftState } from "../../hooks/useDraftState";
import React, { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { assemblyDuration, assemblyShotKey, type AssemblyState, type AssemblySession } from "../../libs/editor/assembly";
import { shotTime } from "../../libs/editor/shots";
import { Tick } from "../ui/TickRow";

export default function AssemblyReview({ state, session, changed, names, onPreview, onCreate, onClose }: {
  state: AssemblyState; session: AssemblySession; changed: boolean; names: Record<string, string>;
  onPreview: (index: number) => void; onCreate: () => void; onClose: () => void;
}) {
  const { t } = useTranslation();
  const [sceneConsent, setSceneConsent] = useState<string | null>(null);
  const sceneScope = `${state.sourceId}:${state.focus ?? ""}:${state.shots.map(assemblyShotKey).join(",")}`;
  useEffect(() => setSceneConsent(null), [sceneScope]);
  if (!state.sourceId) return null;
  const disabled = state.busy || changed;
  const label = (id: string) => { const c = [...state.media, ...state.sounds].find(c => c.id === id); return c ? names[c.mediaId] || t(c.kind === "image" ? "editor.app.photo" : c.kind === "audio" ? "editor.video.sound" : "editor.video.video") : id; };
  const errors = { selectMedia: "editor.video.emptyTimeline", limit: "editor.shots.hint", changed: "editor.agent.failed", failed: "common.somethingWentWrong", noMatch: "editor.assembly.noMatch", matchLimit: "editor.assembly.matchLimit", matchDuration: "editor.assembly.matchDuration", matchFailed: "editor.assembly.matchFailed" };
  const button = (text: string, action: () => void, blocked = disabled, identity = text, chosen?: boolean) => <Pressable key={identity} accessibilityRole="button" accessibilityLabel={text} accessibilityState={{ selected: chosen, disabled: blocked }} disabled={blocked} onPress={() => { if (!blocked) action(); }} className={`rounded-lg border px-2 py-1 ${chosen ? "border-white bg-white/15" : "border-white/20"}`} style={{ opacity: blocked ? 0.4 : 1 }}><Text className="text-white text-xs">{text}</Text></Pressable>;
  return <View className="border-t border-white/10 py-3" style={{ gap: 10 }}>
    <Text className="text-white text-sm font-medium">{t("easyTrade.reviewTitle")} · {t("editor.video.video")}</Text>
    <Text className="text-theme-neutrals-300 text-xs">{t("editor.export.duration", { value: Number.isFinite(assemblyDuration(state)) ? assemblyDuration(state).toFixed(2) : "—" })}</Text>
    {(changed || state.error) && <Text accessibilityLiveRegion="polite" className="text-theme-neutrals-300 text-xs">{t(changed ? "editor.agent.failed" : errors[state.error!])}</Text>}
    <TextInput accessibilityLabel={t("editor.highlights.focus")} placeholder={t("editor.highlights.focus")} maxLength={240} editable={!disabled} value={state.focus ?? ""} onChangeText={value => session.focus(value)} className="rounded-lg border border-white/20 px-2 py-1 text-white" />
    <Pressable accessibilityRole="checkbox" accessibilityLabel={t("editor.assembly.matchConsent")} accessibilityState={{ checked: sceneConsent === sceneScope, disabled }} disabled={disabled} onPress={() => setSceneConsent(sceneConsent === sceneScope ? null : sceneScope)} className="flex-row items-center" style={{ gap: 8 }}><Tick checked={sceneConsent === sceneScope} /><Text className="flex-1 text-white text-xs">{t("editor.assembly.matchConsent")}</Text></Pressable>
    <Text className="text-theme-neutrals-300 text-xs">{t("editor.highlights.visualPrivacy")}</Text>
    {button(t("editor.assembly.matchScenes"), () => { void session.match(true); }, disabled || sceneConsent !== sceneScope || (state.focus?.trim().length ?? 0) < 2 || !state.shots.length)}
    {state.matching && <Text accessibilityLiveRegion="polite" className="text-theme-neutrals-300 text-xs">{t("editor.highlights.ranking")} · {Math.round((state.matchProgress ?? 0) * 100)}%</Text>}
    {["noMatch", "matchLimit", "matchDuration", "matchFailed"].includes(state.error ?? "") && button(t("editor.assembly.reviewManually"), () => { session.reviewManually(); })}
    {state.media.map(c => <Pressable key={c.id} accessibilityRole="checkbox" accessibilityLabel={label(c.id)} accessibilityState={{ checked: state.shots.some(s => s.id === c.id), disabled }} disabled={disabled} onPress={() => session.toggle(c.id)} className="flex-row items-center" style={{ gap: 8 }}><Tick checked={state.shots.some(s => s.id === c.id)} /><Text numberOfLines={1} className="flex-1 text-white text-xs">{label(c.id)}</Text></Pressable>)}
    {state.shots.map((s, index) => <View key={assemblyShotKey(s)} className="border-t border-white/10 pt-2" style={{ gap: 6 }}>
      {state.sceneMatches?.[assemblyShotKey(s)] && <Text className="text-theme-neutrals-300 text-xs">{state.sceneMatches[assemblyShotKey(s)]}</Text>}
      <Text numberOfLines={1} className="text-white text-xs">{index + 1}. {label(s.id)}</Text>
      <View className="flex-row flex-wrap" style={{ gap: 8 }}>
        {button(`${t("editor.menu.bringForward")} ${index + 1}`, () => session.move(index, -1), disabled || index === 0)}
        {button(`${t("editor.menu.sendBackward")} ${index + 1}`, () => session.move(index, 1), disabled || index + 1 === state.shots.length)}
        {button(`${t("editor.shots.split")} ${index + 1}`, () => session.split(index), disabled || !Number.isFinite(s.duration) || s.duration < 0.1 || state.shots.length >= 100)}
        {button(`${t("common.delete")} ${index + 1}`, () => session.remove(index))}
      </View>
      <View className="flex-row items-center flex-wrap" style={{ gap: 8 }}>
        <Text className="text-theme-neutrals-300 text-xs">{t("editor.shots.preview")}</Text>
        <NumericValue draftScope={`assembly:${state.sourceId}:${assemblyShotKey(s)}:${state.shotScopes?.[assemblyShotKey(s)] ?? ""}:offset`} value={s.offset} label={`${t("editor.shots.preview")} ${index + 1}`} disabled={disabled} commit={value => session.range(assemblyShotKey(s), value, s.duration)} />
        <Text className="text-theme-neutrals-300 text-xs">{t("filters.duration")}</Text>
        <NumericValue draftScope={`assembly:${state.sourceId}:${assemblyShotKey(s)}:${state.shotScopes?.[assemblyShotKey(s)] ?? ""}:duration`} value={s.duration} label={`${t("filters.duration")} ${index + 1}`} disabled={disabled} commit={value => session.range(assemblyShotKey(s), s.offset, value)} />
      </View>
      {button(`${t("editor.shots.preview")} ${previewRange(s.offset, s.duration)}`, () => onPreview(index), disabled || state.error === "limit")}
    </View>)}
    <Text className="text-theme-neutrals-300 text-xs">{t("editor.video.transition")}</Text>
    <View className="flex-row flex-wrap" style={{ gap: 8 }}>{button(t("editor.video.none"), () => session.transition(null), disabled, "none", state.transition === null)}{button(t("editor.video.tFade"), () => session.transition("fade"), disabled, "fade", state.transition === "fade")}</View>
    <Text className="text-theme-neutrals-300 text-xs">{t("editor.video.sound")}</Text>
    <View className="flex-row flex-wrap" style={{ gap: 8 }}>{button(t("editor.video.none"), () => session.sound(null), disabled, "none", state.soundId === null)}{state.sounds.map(c => button(label(c.id), () => session.sound(c.id), disabled, c.id, state.soundId === c.id))}</View>
    <View className="flex-row flex-wrap" style={{ gap: 8 }}>
      {state.undo && button(t("common.undo"), () => session.undo())}
      {button(t(state.busy ? "common.loading" : "nav.create"), onCreate, disabled || !state.shots.length || assemblyDuration(state) > 600 || ["limit", "noMatch", "matchLimit", "matchDuration", "matchFailed"].includes(state.error ?? ""))}
      {button(t("common.cancel"), onClose, false)}
    </View>
  </View>;
}

function NumericValue({ draftScope, value, label, disabled, commit }: { draftScope: string; value: number; label: string; disabled: boolean; commit: (value: number) => void }) {
  const [text, setText] = useDraftState(draftScope, Number.isFinite(value) ? String(value) : "");
  useEffect(() => { if (Number.isFinite(value) && (!text.trim() || Number(text.replace(",", ".")) !== value)) setText.initialize(String(value)); }, [value, setText]);
  useEffect(() => { const next = /^\d+(?:[.,]\d*)?$/.test(text) ? Number(text.replace(",", ".")) : NaN; if (!Object.is(next, value)) commit(next); }, [draftScope]);
  return <TextInput accessibilityLabel={label} editable={!disabled} keyboardType="decimal-pad" value={text} onChangeText={next => { setText(next); commit(/^\d+(?:[.,]\d*)?$/.test(next) ? Number(next.replace(",", ".")) : NaN); }} className="rounded-lg border border-white/20 px-2 py-1 text-white" style={{ minWidth: 60 }} />;
}

function previewRange(offset: number, duration: number) {
  return Number.isFinite(offset) && Number.isFinite(duration) && offset >= 0 && duration > 0
    ? `${shotTime(offset)}–${shotTime(offset + duration)}` : "—";
}
