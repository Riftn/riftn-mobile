import React, { useState } from "react";
import { Keyboard, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { DESIGN_PANEL_NAMES } from "../../libs/editor/designPanels";
import { searchDesignCommands, type DesignToolPanelId } from "../../libs/editor/designCommands";
import KeyboardSpace from "../ui/KeyboardSpace";

function DesignToolSearch({ onChoose }: { onChoose: (id: DesignToolPanelId) => void }) {
  const { t } = useTranslation(), [open, setOpen] = useState(false), [query, setQuery] = useState(""), [recent, setRecent] = useState<DesignToolPanelId[]>([]);
  const matches = searchDesignCommands(query, recent), close = () => { Keyboard.dismiss(); setOpen(false); };
  return <><Pressable accessibilityRole="button" accessibilityHint={t("editor.tools.searchHint", { defaultValue: "Find an editing tool by name or purpose" })} onPress={() => { Keyboard.dismiss(); setQuery(""); setOpen(true); }} className="min-h-[40px] justify-center rounded-lg border border-white/15 px-3"><Text className="text-xs text-white/75">{t("editor.tools.search", { defaultValue: "Search tools" })}</Text></Pressable>
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}><SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: "#0a0a0a" }}><View className="flex-row items-center border-b border-white/10 px-4 py-3" style={{ gap: 12 }}><Text className="flex-1 text-base font-semibold text-white">{t("editor.tools.search", { defaultValue: "Search tools" })}</Text><Pressable accessibilityRole="button" onPress={close} className="min-h-[44px] justify-center rounded-lg px-3"><Text className="text-sm text-white/60">{t("common.close", { defaultValue: "Close" })}</Text></Pressable></View>
      <View className="px-4 py-3"><TextInput autoFocus value={query} onChangeText={setQuery} accessibilityLabel={t("editor.tools.search", { defaultValue: "Search tools" })} placeholder={t("editor.tools.placeholder", { defaultValue: "Try page numbers, photo grids, or merge cells…" })} placeholderTextColor="#777" autoCorrect={false} clearButtonMode="while-editing" returnKeyType="search" onSubmitEditing={() => { if (matches.length === 1) { const command = matches[0]; setRecent(previous => [command.id, ...previous.filter(id => id !== command.id)].slice(0, 5)); close(); onChoose(command.id); } }} className="min-h-[48px] rounded-xl border border-white/20 bg-white/5 px-4 text-sm text-white" /></View>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 20, gap: 4 }}>{!matches.length && <Text accessibilityLiveRegion="polite" className="px-3 py-8 text-center text-sm text-white/45">{t("editor.tools.noResults", { defaultValue: "No matching tools. Try a shorter search." })}</Text>}{matches.map(command => <Pressable key={command.id} accessibilityRole="button" onPress={() => { setRecent(previous => [command.id, ...previous.filter(id => id !== command.id)].slice(0, 5)); close(); onChoose(command.id); }} className="min-h-[64px] justify-center rounded-xl px-3 py-3" style={{ gap: 5 }}><View className="flex-row items-center" style={{ gap: 10 }}><Text className="flex-1 text-sm text-white/90">{t(`editor.designTools.panel.${command.id}`, { defaultValue: DESIGN_PANEL_NAMES[command.id] })}</Text><Text className="text-[10px] text-white/35">{t(`editor.tools.category.${command.category}`, { defaultValue: command.category === "create" ? "Create" : command.category === "edit" ? "Edit" : "Document" })}</Text></View><Text className="text-xs text-white/45">{t(`editor.tools.detail.${command.id}`, { defaultValue: command.detail })}</Text></Pressable>)}</ScrollView>
      <KeyboardSpace />
    </SafeAreaView></Modal>
  </>;
}
// The tool strip re-renders on every canvas drag frame and playback tick; the search sheet does not depend on any of that.
export default React.memo(DesignToolSearch);
