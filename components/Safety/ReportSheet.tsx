/** Says what is wrong with a link or a file. The server hides it once a few people agree. */
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FilesSheet } from "../files/FilesParts";
import { KitButton, useKitColors } from "../page/PageKit";
import { useAuthState } from "../../context/AuthContext";
import { useOpenSignIn } from "../../hooks/useOpenSignIn";
import { toastError, toastSuccess } from "../../libs/toast";
import type { SafetyReportTarget } from "../../libs/file-safety";
import { sendSafetyReport, type SafetyReason } from "../../services/safety.service";

const REASONS: [SafetyReason, string][] = [
  ["malware", "safety.reasonMalware"], ["scam", "safety.reasonScam"], ["child_abuse", "safety.reasonChild"], ["illegal", "safety.reasonIllegal"],
  ["sexual_content", "safety.reasonSexual"], ["copyright", "safety.reasonCopyright"], ["spam", "safety.reasonSpam"], ["other", "safety.reasonOther"],
];

export default function ReportSheet({ report, visible, onClose, onShow }: { report: SafetyReportTarget; visible: boolean; onClose: () => void; onShow?: () => void }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const { isSignedIn } = useAuthState();
  const openSignIn = useOpenSignIn();
  const [reason, setReason] = useState<SafetyReason>("malware");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    if (!isSignedIn) { onClose(); openSignIn(); return; }
    setBusy(true);
    try {
      const sent = await sendSafetyReport({ target: report.target, postId: report.postId, reason, info });
      onClose();
      toastSuccess(t(sent?.already ? "safety.reportAlready" : sent?.hidden ? "safety.reportHidden" : "safety.reportSent"));
      setInfo("");
    } catch {
      toastError(t("safety.reportFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FilesSheet visible={visible} onClose={onClose} onShow={onShow} title={t("safety.reportTitle", { name: report.name })} subtitle={t("safety.reportBody")}>
      <View testID="safety-report">
        <View style={styles.reasons} accessibilityRole="radiogroup">
          {REASONS.map(([id, key]) => {
            const on = reason === id;
            return (
              <Pressable key={id} onPress={() => setReason(id)} accessibilityRole="radio" accessibilityState={{ checked: on }}>
                <View style={[styles.reason, { borderRadius: c.isMinimal ? 0 : 10, backgroundColor: on ? c.activeBg : c.chipBg, borderColor: on ? c.activeBg : c.hairline }]}>
                  <Text style={[styles.reasonText, { color: on ? c.activeInk : "#FFFFFF" }]}>{t(key)}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          value={info}
          onChangeText={setInfo}
          maxLength={500}
          multiline
          placeholder={t("safety.tellUsMore")}
          accessibilityLabel={t("safety.tellUsMore")}
          placeholderTextColor="#A1A1AA"
          style={[styles.input, { backgroundColor: c.chipBg, borderColor: c.hairline, borderRadius: c.isMinimal ? 0 : 10 }]}
        />
        <KitButton label={t("safety.reportSend")} disabled={busy} style={{ marginTop: 16 }} onPress={() => void submit()} />
      </View>
    </FilesSheet>
  );
}

const styles = StyleSheet.create({
  reasons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  reason: { height: 40, paddingHorizontal: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  reasonText: { fontSize: 13, fontWeight: "600" },
  input: { marginTop: 12, height: 96, padding: 12, borderWidth: 1, color: "#FFFFFF", fontSize: 15, textAlignVertical: "top" },
});
