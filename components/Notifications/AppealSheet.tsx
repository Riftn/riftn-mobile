import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import DraggableSheet, { SheetScrollView } from "../ui/DraggableSheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../ui/Icon";
import { appealModerationDecision } from "../../services/moderation.service";
import useKeyboard from "../../hooks/useKeyboard";
import { useAppTheme } from "../../context/ThemeContext";
import { errorLine } from "../../libs/friendly-error";
import SheetModal from "../ui/SheetModal";
import { DrawerSurface } from "../ui/SheetGlass";
import KeyboardSpace from "../ui/KeyboardSpace";

/**
 * Appeal a moderation decision.
 *
 * The notification behind this already says what was removed and why. What it
 * used to end with was a line asking the creator to email support — no
 * reference, no record, and no way to tell whether anyone read it. This files
 * the appeal against that specific decision and hands back a reference.
 *
 * A plain RN Modal rather than the app's bottom sheet: this is a text field
 * that needs the keyboard, and a sheet that fights the keyboard on Android is
 * a worse experience than a dialog that expects it.
 */

const MIN_REASON = 20;
const MAX_REASON = 4000;

interface AppealSheetProps {
  visible: boolean;
  onClose: () => void;
  notificationId: string;
  /** What the decision was about, shown back so the appeal is unambiguous. */
  subject?: string;
  onFiled?: (ref: string) => void;
}

const AppealSheet: React.FC<AppealSheetProps> = ({
  visible,
  onClose,
  notificationId,
  subject,
  onFiled,
}) => {
  const { t } = useTranslation();
  const [reason, setReason] = useSurfaceDraft("components/Notifications/AppealSheet.tsx:reason", "", notificationId);
  const [submitting, setSubmitting] = useState(false);
  // The Modal runs under the nav bar (edge-to-edge), so the footnote needs the
  // inset. Not while typing: the keyboard already lifts the sheet clear of it.
  const insets = useSafeAreaInsets();
  const { isVisible: kbUp } = useKeyboard();
  // hsla() so System Light's colour pass leaves it alone: the white handle
  // vanished on the light sheet, leaving no visible way to close it.
  const { isLight } = useAppTheme();
  const handleColor = isLight ? "hsla(0,0%,0%,0.28)" : "hsla(0,0%,100%,0.4)";

  // A fresh sheet is a fresh appeal — a kept draft would be filed against
  // whichever decision was opened next.
  useEffect(() => {
    if (!visible) {
      setReason.initialize("");
      setSubmitting(false);
    }
  }, [visible, setReason]);

  const trimmed = reason.trim();
  const canSubmit = trimmed.length >= MIN_REASON && !submitting;

  const submit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const result = await appealModerationDecision({ notificationId, reason: trimmed });
      Alert.alert(
        result.duplicateOf
          ? t("moderation.appealDuplicate", "You have already appealed this")
          : t("moderation.appealSent", "Appeal sent"),
        t("moderation.appealRef", {
          defaultValue: "Reference {{ref}}",
          ref: result.duplicateOf || result.ref,
        }),
      );
      onFiled?.(result.ref);
      onClose();
    } catch (error: any) {
      Alert.alert(t("moderation.appealFailed", "Could not file that appeal"), errorLine(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SheetModal visible={visible} onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1, justifyContent: "flex-end" }}
      >
        {/* Tapping the dimmed page above the sheet closes it, like every other sheet. */}
        <Pressable
          style={{ flex: 1 }}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("common.close", "Close")}
        />
        <DraggableSheet onPullClose={onClose}
          style={{
            overflow: "hidden",
            maxHeight: "90%",
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            padding: 20,
            paddingBottom: kbUp && Platform.OS === "ios" ? 20 : Math.max(20, insets.bottom + 16),
            gap: 12,
          }}
        >
          <DrawerSurface />
          <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
          {/* A handle, no close button: drag the header down to close. */}
          <View style={{ alignItems: "center", marginTop: -8, paddingVertical: 4 }}>
            <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: handleColor }} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name="Scale" size={20} color="#fff" />
            <Text style={{ color: "#fff", fontSize: 18, fontWeight: "700", flex: 1 }}>
              {t("moderation.appealTitle", "Appeal this decision")}
            </Text>
          </View>

          <Text style={{ color: "#a1a1aa", fontSize: 13 }}>
            {subject
              ? t("moderation.appealSubtitleSubject", {
                  defaultValue: "A person will read this and look again at {{subject}}.",
                  subject,
                })
              : t("moderation.appealSubtitle", "A person will read this and look at the decision again.")}
          </Text>

          <TextInput
            value={reason}
            onChangeText={setReason}
            multiline
            maxLength={MAX_REASON}
            placeholder={t(
              "moderation.appealPlaceholder",
              "What do you think was missed? Context about the content helps more than anything else.",
            )}
            placeholderTextColor="#808089"
            style={{
              minHeight: 120,
              maxHeight: 220,
              backgroundColor: "rgba(255,255,255,0.05)",
              borderRadius: 12,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.1)",
              color: "#fff",
              padding: 12,
              textAlignVertical: "top",
              fontSize: 14,
            }}
          />

          <Text style={{ color: "#808089", fontSize: 11, textAlign: "right" }}>
            {trimmed.length < MIN_REASON
              ? t("moderation.appealMore", {
                  defaultValue: "Characters still needed: {{count}}",
                  count: MIN_REASON - trimmed.length,
                })
              : reason.length >= MAX_REASON * 0.8 ? `${reason.length}/${MAX_REASON}` : " "}
          </Text>

          <Pressable
            onPress={submit}
            disabled={!canSubmit}
            style={{
              backgroundColor: "#fff",
              opacity: canSubmit ? 1 : 0.5,
              borderRadius: 10,
              paddingVertical: 13,
              alignItems: "center",
            }}
          >
            {submitting ? (
              <ActivityIndicator color="#09090B" />
            ) : (
              <Text style={{ color: "#09090B", fontWeight: "600" }}>
                {t("moderation.appealSend", "Send appeal")}
              </Text>
            )}
          </Pressable>

          <Text style={{ color: "#808089", fontSize: 11 }}>
            {t(
              "moderation.appealFootnote",
              "You get a reference number, and the answer comes back here. One appeal per decision.",
            )}
          </Text>
        </SheetScrollView>
        <KeyboardSpace />
        </DraggableSheet>
      </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </SheetModal>
  );
};

export default React.memo(AppealSheet);
