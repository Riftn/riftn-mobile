/**
 * Moves a share menu on to the picture preview. The menu leaves the screen
 * first (an iPhone shows one sheet at a time), the preview takes its place,
 * and the menu's own onClose runs once the preview has gone too.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

type Step = "menu" | "leaving" | "open" | "closing";

export function usePostShotStep(visible: boolean, onClose: () => void, tokenId?: number | string) {
  const [step, setStep] = useState<Step>("menu");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wait = useCallback((next: () => void, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; next(); }, ms);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => { if (!visible) setStep("menu"); }, [visible]);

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

  // Loaded on the first use: most menus are closed again without it.
  let sheet: React.ReactNode = null;
  if (tokenId != null && step !== "menu" && step !== "leaving") {
    const PostShotSheet = (require("./PostShotSheet") as typeof import("./PostShotSheet")).default;
    sheet = <PostShotSheet visible={step === "open"} onClose={close} tokenId={tokenId} />;
  }
  return { menuVisible: visible && step === "menu", start, onMenuDismiss, sheet };
}
