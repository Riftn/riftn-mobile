/** The last question before somebody else's file is saved, or why it can't be. */
import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FileBadge, FilesSheet } from "../files/FilesParts";
import { KitButton, useKitColors } from "../page/PageKit";
import { checkFile, type FileCheck } from "../../services/safety.service";
import { isPlainFile, type FileToSave, type SafetyReportTarget } from "../../libs/file-safety";
import SafetyLine from "./SafetyLine";

const ASK_AGAIN_MS = 3_000;
const TRIES = 6;

const BLOCKED: Record<string, string> = { virus: "safety.blockedVirus", program: "safety.blockedProgram", reported: "safety.blockedReported" };
const CARE: Record<string, string> = { archive_program: "safety.careProgram", locked_archive: "safety.careLocked", suspicious: "safety.careSuspicious", careful: "safety.careGeneral" };

export default function FileSheet({ file, visible, onClose, onShow, onDismiss, onSave, onReport }: {
  file: FileToSave;
  visible: boolean;
  onClose: () => void;
  onShow?: () => void;
  onDismiss?: () => void;
  onSave: () => void;
  onReport: (report: SafetyReportTarget) => void;
}) {
  const { t } = useTranslation();
  const c = useKitColors();
  const [check, setCheck] = useState<FileCheck | null | undefined>(undefined);
  const [gaveUp, setGaveUp] = useState(false);
  const now = useRef({ visible, onClose, onSave });
  now.current = { visible, onClose, onSave };

  useEffect(() => {
    // Without an address there is nothing to ask again about; the row it came from keeps up by itself.
    setGaveUp(!file.url);
    setCheck(file.url ? undefined : file.check ?? null);
    if (!file.url) return;
    const { url, name } = file;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async (tries: number) => {
      const found = await checkFile(url, name);
      if (!live) return;
      setCheck(found);
      // A picture or a PDF that turns out fine saves by itself; the tap already asked for it.
      if (found?.state === "clean" && !found.reason && isPlainFile(name)) {
        // Closed by hand in the meantime: that was a no.
        if (now.current.visible) { now.current.onClose(); now.current.onSave(); }
        return;
      }
      if (found?.state !== "checking") return;
      if (tries >= TRIES) setGaveUp(true);
      else timer = setTimeout(() => void ask(tries + 1), ASK_AGAIN_MS);
    };
    void ask(1);
    return () => { live = false; clearTimeout(timer); };
  }, [file]);

  const blocked = check?.state === "blocked";
  const waiting = check === undefined || (check?.state === "checking" && !gaveUp);
  const canSave = !blocked && !waiting && check?.state !== "checking";
  const care = check?.reason ? CARE[check.reason] : undefined;
  const target = file.reportTarget;

  return (
    <FilesSheet visible={visible} onClose={onClose} onShow={onShow} onDismiss={onDismiss} title={t(blocked ? "safety.fileBlocked" : "safety.fileTitle")} subtitle={blocked ? undefined : t("safety.fileBody")}>
      <View testID="file-sheet">
        <View style={[styles.box, { backgroundColor: c.chipBg, borderColor: c.hairline }]}>
          <FileBadge name={file.name} kind="other" />
          <Text style={styles.name} numberOfLines={3}>{file.name}</Text>
        </View>

        {blocked ? <SafetyLine tone="stop">{t(BLOCKED[check.reason ?? ""] ?? "safety.blockedReported")}</SafetyLine>
          : file.sealed ? <SafetyLine tone="care">{t("safety.fileSealed")}</SafetyLine>
          : waiting ? <SafetyLine tone="wait">{t("safety.fileChecking")}</SafetyLine>
          : check?.state === "checking" ? <SafetyLine tone="plain">{t("safety.fileStillChecking")}</SafetyLine>
          : check?.state === "clean" ? <SafetyLine tone="ok">{t("safety.fileClean")}</SafetyLine>
          : <SafetyLine tone="care">{t(check?.reason === "too_big" ? "safety.fileTooBig" : "safety.fileUnknown")}</SafetyLine>}
        {care ? <SafetyLine tone="care">{t(care)}</SafetyLine> : null}
        {!care && file.sealed && !isPlainFile(file.name) ? <SafetyLine tone="care">{t("safety.careGeneral")}</SafetyLine> : null}

        <View style={styles.buttons}>
          <KitButton label={t("safety.goBack")} variant={blocked ? "primary" : "quiet"} style={styles.half} onPress={onClose} />
          {blocked ? null : <KitButton label={t("safety.saveFile")} disabled={!canSave} style={styles.half} onPress={() => { onClose(); onSave(); }} />}
        </View>
        {target && check?.reason !== "reported" ? (
          <Text accessibilityRole="button" style={styles.report} onPress={() => onReport({ target, postId: file.postId, name: file.name })}>{t("safety.report")}</Text>
        ) : null}
      </View>
    </FilesSheet>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 12, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  name: { flex: 1, color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontWeight: "600" },
  buttons: { flexDirection: "row", gap: 8, marginTop: 20 },
  half: { flex: 1 },
  report: { alignSelf: "center", color: "#A1A1AA", fontSize: 13, fontWeight: "600", paddingHorizontal: 16, paddingVertical: 14, marginTop: 4 },
});
