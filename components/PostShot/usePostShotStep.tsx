/**
 * Moves a share menu on to the picture preview. The menu leaves the screen
 * first (an iPhone shows one sheet at a time), the preview takes its place,
 * and the menu's own onClose runs once the preview has gone too.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

/**
 * From a share menu to the quote page. An iPhone shows nothing over a sheet
 * that is still leaving; on Android the page comes up under it, so it only
 * waits for the sheet to have started.
 */
export const QUOTE_WAIT_MS = Platform.OS === "ios" ? 300 : 50;

type Step = "menu" | "leaving" | "open" | "closing";

/** Kept out of the feed's own code: most menus are closed again without it. */
const loadSheet = () => (require("./PostShotSheet") as typeof import("./PostShotSheet")).default;

export function usePostShotStep(visible: boolean, onClose: () => void, tokenId?: number | string) {
  const [step, setStep] = useState<Step>("menu");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wait = useCallback((next: () => void, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; next(); }, ms);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => { if (!visible) setStep("menu"); }, [visible]);
  // Read while the menu is being looked at, so the preview follows the tap at once.
  useEffect(() => {
    if (!visible || tokenId == null) return;
    const early = setTimeout(loadSheet, 600);
    return () => clearTimeout(early);
  }, [visible, tokenId]);

  const start = useCallback(() => {
    setStep("leaving");
    // An interrupted dismissal on an iPhone may never report back.
    wait(() => setStep((now) => (now === "leaving" ? "open" : now)), Platform.OS === "ios" ? 550 : 260);
  }, [wait]);
  const onMenuDismiss = useCallback(() => {
    setStep((now) => (now === "leaving" ? "open" : now));
  }, []);
  const close = useCallback(() => {
    setStep("closing");
    wait(onClose, 320);
  }, [wait, onClose]);

  let sheet: React.ReactNode = null;
  if (tokenId != null && step !== "menu" && step !== "leaving") {
    const PostShotSheet = loadSheet();
    sheet = <PostShotSheet visible={step === "open"} onClose={close} tokenId={tokenId} />;
  }
  return { menuVisible: visible && step === "menu", start, onMenuDismiss, sheet };
}
