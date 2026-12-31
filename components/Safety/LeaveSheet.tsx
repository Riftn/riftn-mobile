/** "You're leaving Riftn": the real address, what we know about it, and the choice. */
import React, { useEffect, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import { FilesSheet } from "../files/FilesParts";
import { KitButton, useKitColors } from "../page/PageKit";
import { checkLink, type LinkCheck } from "../../services/safety.service";
import { hasLookalikeLetters, isDownloadLink, isShortLink } from "../../libs/outside-links";
import type { SafetyReportTarget } from "../../libs/file-safety";
import SafetyLine from "./SafetyLine";

/** Long enough for an answer, short enough that a slow check never holds anybody up. */
const WAIT_MS = 2_500;

export default function LeaveSheet({ url, visible, onClose, onShow, onDismiss, onOpen, onReport }: {
  url: URL;
  visible: boolean;
  onClose: () => void;
  onShow?: () => void;
  onDismiss?: () => void;
  onOpen: (always: boolean) => void;
  onReport: (report: SafetyReportTarget) => void;
}) {
  const { t } = useTranslation();
  const c = useKitColors();
  const [check, setCheck] = useState<LinkCheck | null | undefined>(undefined);
  const [always, setAlways] = useState(false);

  useEffect(() => {
    let live = true;
    // A late answer still counts: the sheet turns red if it is bad.
    const timer = setTimeout(() => { if (live) setCheck((found) => found ?? null); }, WAIT_MS);
    void checkLink(url.href).then((found) => { if (live) setCheck(found); });
    return () => { live = false; clearTimeout(timer); };
  }, [url]);

  const site = url.hostname.replace(/^www\./, "");
  const danger = check?.state === "danger";
  const program = check?.state === "program";
  const stop = danger || program;
  const saves = isDownloadLink(url) || !!check?.download;
  const short = isShortLink(url);
  const hidden = hasLookalikeLetters(url);
  const named = !!(url.username || url.password);

  return (
    <FilesSheet
      visible={visible}
      onClose={onClose}
      onShow={onShow}
      onDismiss={onDismiss}
      title={t(danger ? "safety.dangerTitle" : program ? "safety.programTitle" : "safety.leaveTitle")}
      subtitle={stop ? undefined : t("safety.leaveBody")}
    >
      <View testID="leave-sheet">
        <View style={[styles.box, { backgroundColor: c.chipBg, borderColor: c.hairline }]}>
          <Text style={styles.site}>{site}</Text>
          <ScrollView style={styles.addressBox} nestedScrollEnabled><Text style={styles.address}>{url.href}</Text></ScrollView>
        </View>

        {danger ? (
          <>
            <SafetyLine tone="stop">{t(check.reason === "google" ? "safety.dangerGoogle" : check.reason === "reported" ? "safety.dangerReported" : "safety.dangerListed")}</SafetyLine>
            {check.reason === "google" ? (
              <Text accessibilityRole="link" style={styles.notice} onPress={() => { void Linking.openURL("https://cloud.google.com/web-risk/docs/advisory").catch(() => undefined); }}>{t("safety.googleNotice")}</Text>
            ) : null}
          </>
        ) : program ? (
          <SafetyLine tone="stop">{t("safety.programBody")}</SafetyLine>
        ) : (
          <>
            {check === undefined ? <SafetyLine tone="wait">{t("safety.checkingSite")}</SafetyLine>
              : check ? <SafetyLine tone="ok">{t("safety.siteNotListed")}</SafetyLine>
              : <SafetyLine tone="plain">{t("safety.siteUnknown")}</SafetyLine>}
            {named ? <SafetyLine tone="care">{t("safety.signInNote")}</SafetyLine> : null}
            {hidden ? <SafetyLine tone="care">{t("safety.lookalikeNote")}</SafetyLine> : null}
            {short ? <SafetyLine tone="care">{t("safety.shortNote")}</SafetyLine> : null}
            {saves ? <SafetyLine tone="care">{`${t("safety.downloadNote")} ${t("safety.fileBody")}`}</SafetyLine> : null}
          </>
        )}

        {!stop && !saves && !short && !hidden && !named ? (
          <SwitchLine style={styles.always}>
            <Text style={styles.alwaysText}>{t("safety.alwaysOpen", { site })}</Text>
            <CustomSwitch value={always} onValueChange={setAlways} accessibilityLabel={t("safety.alwaysOpen", { site })} />
          </SwitchLine>
        ) : null}

        <View style={styles.buttons}>
          <KitButton label={t("safety.goBack")} variant={stop ? "primary" : "quiet"} style={styles.half} onPress={onClose} />
          {stop ? null : <KitButton label={t("safety.openSite")} disabled={check === undefined} style={styles.half} onPress={() => { onClose(); onOpen(always); }} />}
        </View>
        {danger && check.reason === "reported" ? null : (
          <Text accessibilityRole="button" style={styles.report} onPress={() => onReport({ target: url.href, name: site })}>{t("safety.report")}</Text>
        )}
      </View>
    </FilesSheet>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 12, padding: 12 },
  site: { color: "#FFFFFF", fontSize: 17, lineHeight: 22, fontWeight: "600", writingDirection: "ltr" },
  addressBox: { maxHeight: 56, marginTop: 4, flexGrow: 0 },
  address: { color: "#A1A1AA", fontSize: 13, lineHeight: 18, writingDirection: "ltr" },
  notice: { color: "#A1A1AA", fontSize: 13, textDecorationLine: "underline", marginLeft: 26, marginTop: 6 },
  always: { marginTop: 14, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 },
  alwaysText: { flex: 1, color: "#FFFFFF", fontSize: 14, lineHeight: 19 },
  buttons: { flexDirection: "row", gap: 8, marginTop: 16 },
  half: { flex: 1 },
  report: { alignSelf: "center", color: "#A1A1AA", fontSize: 13, fontWeight: "600", paddingHorizontal: 16, paddingVertical: 14, marginTop: 4 },
});
