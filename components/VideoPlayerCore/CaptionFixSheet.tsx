import { useSurfaceDraft, draftIdentity } from '../../hooks/useSurfaceDraft';
import DraggableSheet, { SheetScrollView } from "../ui/DraggableSheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
/**
 * Fix a line of auto-generated subtitles.
 *
 * Auto-captions mangle accents, cross-talk, names and jargon, and the person
 * who can hear the difference is the one watching, not the one who uploaded
 * it. A fix goes up as a suggestion; one other viewer agreeing puts it live
 * for everyone, on both clients.
 *
 * Keyed on the transcript's segment index rather than the displayed line,
 * because the overlay re-wraps segments to fit the screen and those wrapped
 * lines have no stable identity.
 */

import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCorrectionActions } from "../../hooks/useTranscriptCorrections";
import useKeyboard from "../../hooks/useKeyboard";
import SheetModal from "../ui/SheetModal";
import { DrawerSurface } from "../ui/SheetGlass";
import KeyboardSpace from "../ui/KeyboardSpace";

const MAX_TEXT = 500;

interface CaptionFixSheetProps {
  visible: boolean;
  onClose: () => void;
  transcriptId: string | null;
  /** Index into the transcript's own segments array. */
  segmentIndex: number | null;
  /** What the line says now — the starting point, and the row's own record. */
  originalText: string;
}

const CaptionFixSheet: React.FC<CaptionFixSheetProps> = ({
  visible,
  onClose,
  transcriptId,
  segmentIndex,
  originalText,
}) => {
  const { t } = useTranslation();
  const [text, setText] = useSurfaceDraft("components/VideoPlayerCore/CaptionFixSheet.tsx:text", originalText, `${transcriptId}:${segmentIndex}`);
  const { submit } = useCorrectionActions(transcriptId);
  // The Modal runs under the nav bar (edge-to-edge), so Submit needs the inset.
  // Not while typing: the keyboard already lifts the sheet clear of the bar.
  const insets = useSafeAreaInsets();
  const { isVisible: kbUp } = useKeyboard();

  // Each open starts from the line as it currently reads: a kept draft would
  // be filed against whichever line was open next.
  useEffect(() => {
    if (visible) setText.initialize(originalText);
  }, [visible, originalText, setText]);

  const trimmed = text.trim();
  const canSubmit =
    !!transcriptId &&
    segmentIndex != null &&
    trimmed.length > 0 &&
    trimmed !== originalText.trim() &&
    !submit.isPending;

  const send = () => {
    if (!canSubmit) return;
    submit.mutate(
      { segmentIndex: segmentIndex!, text: trimmed, originalText },
      { onSuccess: () => { setText.complete(text, text); onClose(); } },
    );
  };

  return (
    <SheetModal visible={visible} onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.wrap}
      >
        <DraggableSheet onPullClose={onClose} style={[styles.sheet, { paddingBottom: kbUp && Platform.OS === "ios" ? 20 : Math.max(20, insets.bottom + 16) }]}>
          <DrawerSurface />
          <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
          <View style={styles.header}>
            <Text style={styles.title}>{t("transcript.fixThisLine")}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t("common.close")}>
              <Ionicons name="close" size={20} color="#a1a1aa" />
            </Pressable>
          </View>

          <Text style={styles.hint}>
            {segmentIndex == null
              ? t("transcript.fixPlayToLine")
              : t("transcript.fixAgreeHint")}
          </Text>

          {segmentIndex != null && (
            <>
              <Text style={styles.originalLabel}>{t("transcript.fixNowReads")}</Text>
              <Text style={styles.original}>{originalText}</Text>

              <TextInput
                value={text}
                onChangeText={setText}
                multiline
                maxLength={MAX_TEXT}
                placeholder={t("transcript.fixPlaceholder")}
                placeholderTextColor="#52525b"
                style={styles.input}
              />

              <Pressable
                onPress={send}
                disabled={!canSubmit}
                style={[styles.button, !canSubmit && styles.buttonOff]}
              >
                {submit.isPending ? (
                  <ActivityIndicator color="#09090B" />
                ) : (
                  <Text style={[styles.buttonText, !canSubmit && styles.buttonTextOff]}>
                    {t("transcript.fixSubmit")}
                  </Text>
                )}
              </Pressable>
            </>
          )}
        </SheetScrollView>
        <KeyboardSpace />
        </DraggableSheet>
      </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </SheetModal>
  );
};

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject },
  wrap: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    maxHeight: "90%",
    overflow: "hidden",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    gap: 10,
  },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: "#fff", fontSize: 17, fontWeight: "600" },
  hint: { color: "#a1a1aa", fontSize: 13 },
  originalLabel: { color: "#52525b", fontSize: 12, marginTop: 4 },
  original: { color: "#d4d4d8", fontSize: 14, lineHeight: 19 },
  input: {
    minHeight: 90,
    maxHeight: 180,
    backgroundColor: "#18181B",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#27272a",
    color: "#fff",
    padding: 12,
    textAlignVertical: "top",
    fontSize: 14,
    marginTop: 4,
  },
  button: {
    backgroundColor: "#fff",
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 4,
  },
  buttonOff: { backgroundColor: "#3f3f46" },
  buttonText: { color: "#09090B", fontWeight: "600" },
  buttonTextOff: { color: "#a1a1aa" },
});

export default React.memo(CaptionFixSheet);
