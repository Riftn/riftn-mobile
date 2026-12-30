/**
 * Where the "You're leaving Riftn", "Save this file?" and report sheets open.
 * One lives at the app root and one inside every sheet (iOS shows nothing over
 * an open sheet from outside it); the newest open one answers.
 */
import React, { useEffect, useRef, useState } from "react";
import { Alert, Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { addSafetyHost, type SafetyAsk } from "../../libs/safety-host";
import { isRememberedSite, rememberSite } from "../../libs/outside-links";
import type { SafetyReportTarget } from "../../libs/file-safety";
import { checkLink } from "../../services/safety.service";

/** iOS opens nothing while a sheet is still sliding away, so it waits for the sheet to say it is gone, this long at most. */
const GONE_BY_MS = 1_000;

const QUICK_CHECK_MS = 1_500;
const SHOW_BY_MS = 1_500;

export default function SafetyHost({ nested = false, active = true }: { nested?: boolean; active?: boolean }) {
  const { t } = useTranslation();
  const [ask, setAsk] = useState<SafetyAsk | null>(null);
  const [open, setOpen] = useState(false);
  const shown = useRef(false);
  const waiting = useRef<(() => void) | null>(null);
  const runWaiting = () => {
    const run = waiting.current;
    waiting.current = null;
    run?.();
  };
  const afterClose = (run: () => void) => {
    waiting.current = run;
    setTimeout(() => { if (waiting.current === run) runWaiting(); }, Platform.OS === "ios" ? GONE_BY_MS : 0);
  };

  useEffect(() => {
    if (!active) { setOpen(false); return; }
    const show = (next: SafetyAsk) => { shown.current = false; setAsk(next); setOpen(true); };
    return addSafetyHost((next) => {
      if (!("link" in next) || !isRememberedSite(next.link.url)) { show(next); return; }
      // Chosen to always open, with one last look at the lists.
      const late = new Promise<null>((done) => { setTimeout(() => done(null), QUICK_CHECK_MS); });
      void Promise.race([checkLink(next.link.url.href), late]).then((found) => {
        if (found && found.state !== "ok") show(next);
        else next.link.open();
      });
    }, nested);
  }, [active, nested]);

  // A full-screen window with no host of its own keeps iOS from showing the
  // sheet. A plain system question still gets through, so no link goes dead.
  useEffect(() => {
    if (!open || !ask || nested || Platform.OS !== "ios") return;
    const timer = setTimeout(() => {
      if (shown.current) return;
      setOpen(false);
      if ("report" in ask) return;
      const go = "link" in ask ? ask.link.open : ask.file.save;
      const blocked = "file" in ask && ask.file.check?.state === "blocked";
      Alert.alert(
        t("link" in ask ? "safety.leaveTitle" : blocked ? "safety.fileBlocked" : "safety.fileTitle"),
        "link" in ask ? ask.link.url.href : ask.file.name,
        [
          { text: t("safety.goBack"), style: "cancel" },
          ...(blocked ? [] : [{ text: t("link" in ask ? "safety.openSite" : "safety.saveFile"), onPress: go }]),
        ],
      );
    }, SHOW_BY_MS);
    return () => clearTimeout(timer);
  }, [open, ask, nested, t]);

  if (!ask) return null;
  // Loaded with the first question: most sessions never ask one.
  const LeaveSheet = (require("./LeaveSheet") as typeof import("./LeaveSheet")).default;
  const FileSheet = (require("./FileSheet") as typeof import("./FileSheet")).default;
  const ReportSheet = (require("./ReportSheet") as typeof import("./ReportSheet")).default;
  const common = { visible: open, onClose: () => setOpen(false), onShow: () => { shown.current = true; } };
  const onDismiss = Platform.OS === "ios" ? runWaiting : undefined;
  const onReport = (report: SafetyReportTarget) => setAsk({ report });
  if ("link" in ask) {
    const { url, open: go } = ask.link;
    return <LeaveSheet key={url.href} {...common} onDismiss={onDismiss} url={url} onReport={onReport} onOpen={(always) => { if (always) rememberSite(url); afterClose(go); }} />;
  }
  if ("file" in ask) return <FileSheet {...common} onDismiss={onDismiss} file={ask.file} onReport={onReport} onSave={() => afterClose(ask.file.save)} />;
  return <ReportSheet {...common} report={ask.report} />;
}
