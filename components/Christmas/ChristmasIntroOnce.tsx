import React, { useEffect, useRef, useState } from "react";
import { useAuthActions, useAuthState, useUser } from "../../context/AuthContext";
import { AuthService } from "../../services/auth.service";
import { getAccount } from "../../services/user.service";
import {
  CHRISTMAS_INTRO_SEEN_FIELD,
  christmasIntroSeenOnAccount,
  christmasSeason,
} from "../../libs/christmasIntro";
import ChristmasIntro from "./ChristmasIntro";
import {
  christmasIntroSeenHere,
  christmasIntroStartedAt,
  markChristmasIntroSeen,
  onChristmasIntroClaimed,
  setChristmasAccountCustoms,
} from "./christmasSeen";

/** The account answered "seen" this soon after the start: stop it. */
const LATE_STOP_MS = 1500;

/**
 * Mounts the December intro and keeps it to once per person: hands the
 * account's customs to the claim (christmasSeen), stops the intro if the
 * account turns out to have seen it already, and writes a play on this phone
 * to the account so the person's other devices skip it. Web does the same in
 * ChristmasIntroGate.
 */
export default function ChristmasIntroOnce() {
  const user = useUser() as unknown as { customs?: Record<string, string>; username?: string; address?: string; _id?: string } | null;
  const { isSignedIn } = useAuthState();
  const { patchUser } = useAuthActions();
  const customs = isSignedIn ? user?.customs : undefined;
  const ident = (isSignedIn && (user?.username || user?.address || user?._id)) || "";
  const [stopped, setStopped] = useState(false);
  const [claims, setClaims] = useState(0);
  const savedFor = useRef<string | null>(null);

  setChristmasAccountCustoms(customs);
  useEffect(() => onChristmasIntroClaimed(() => setClaims((n) => n + 1)), []);

  useEffect(() => {
    if (!isSignedIn || !ident || !user) return;
    if (christmasIntroSeenOnAccount(customs)) {
      markChristmasIntroSeen();
      // Seen on another device (not our own write echoing back): stop a fresh start.
      const started = christmasIntroStartedAt();
      if (savedFor.current !== ident && started && Date.now() - started < LATE_STOP_MS) setStopped(true);
      return;
    }
    if (savedFor.current === ident) return;
    let cancelled = false;
    void (async () => {
      if (!(await christmasIntroSeenHere()) || cancelled || savedFor.current === ident) return;
      savedFor.current = ident;
      // Merge over the account's saved customs, not this phone's cached copy.
      let existing: Record<string, string> = { ...(customs ?? {}) };
      try {
        const res: any = await getAccount(ident);
        const core = res?.data?.result || res?.result;
        if (core?.customs && typeof core.customs === "object") existing = { ...existing, ...core.customs };
      } catch { /* use the cached copy */ }
      if (christmasIntroSeenOnAccount(existing)) return;
      const merged = { ...existing, [CHRISTMAS_INTRO_SEEN_FIELD]: christmasSeason() };
      try {
        await AuthService.updateProfile({ customs: JSON.stringify(merged) });
        patchUser({ customs: merged } as any).catch(() => {});
      } catch {
        savedFor.current = null;
      }
    })();
    return () => { cancelled = true; };
  }, [isSignedIn, ident, user, customs, patchUser, claims]);

  if (stopped) return null;
  return <ChristmasIntro />;
}
