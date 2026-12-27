import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard } from "react-native";
import { useTranslation } from "react-i18next";
import { useAuthActions, useUser } from "../context/AuthContext";
import { toastError, toastInfo } from "../libs/toast";
import { updateDmUserStatus } from "../services/dm/dm.api";
import { DmAction, DmDisableStatus } from "../services/enums/dm-preferences.enum";
import { useSurfaceDraft } from "./useSurfaceDraft";

export interface DmRules {
  /** Anyone can message at all. */
  dmsEnabled: boolean;
  /** People you have no chat with yet can start one. */
  allowNew: boolean;
  /** Tokens someone pays per message; 0 is free. */
  fee: number;
}

/** No rule saved reads as everything on, the same as the server treats it. */
export function readDmRules(user: unknown): DmRules {
  const saved = (user as any)?.dmSettings;
  const rules = (saved?.disables || []) as DmDisableStatus[];
  const dmsEnabled = !rules.includes(DmDisableStatus.ALL);
  return { dmsEnabled, allowNew: dmsEnabled && !rules.includes(DmDisableStatus.NEW_DM), fee: Number(saved?.perMessageFee || 0) };
}

const ruleFor = (p: DmRules): DmDisableStatus =>
  !p.dmsEnabled ? DmDisableStatus.ALL : !p.allowNew ? DmDisableStatus.NEW_DM : DmDisableStatus.ACTIVE_ALL;

/**
 * Who may message you, and what it costs them. One copy for the Settings page
 * and the drawer in Messages.
 *
 * A switch moves with the tap and never locks: taps made while a save is on its
 * way are sent after it, and a save that fails puts back what the account holds.
 */
export function useDmPreferences(draftField: string, active = true) {
  const { t } = useTranslation();
  const user = useUser() as any;
  const { patchUser } = useAuthActions();
  const saved = useMemo(() => readDmRules(user), [user]);
  const [wanted, setWanted] = useState<DmRules | null>(null);
  const shown = wanted ?? saved;
  const [fee, setFee] = useSurfaceDraft<string>(draftField, String(saved.fee));
  const [feeSaving, setFeeSaving] = useState(false);
  const next = useRef<DmRules | null>(null);
  const sent = useRef<DmRules | null>(null);
  const running = useRef(false);

  useEffect(() => {
    if (active) setFee.initialize(String(saved.fee));
  }, [active, saved.fee, setFee]);

  const address = String(user?.walletAddress || user?.address || "").toLowerCase();
  const save = useCallback(async (value: DmRules) => {
    if (!address) { toastInfo(t("settings.mustBeSignedIn")); return; }
    // Leaving the price field and pressing Save land together: one save is enough.
    if (running.current && !next.current && JSON.stringify(sent.current) === JSON.stringify(value)) return;
    next.current = value;
    setWanted(value);
    if (running.current) return;
    running.current = true;
    try {
      while (next.current) {
        const sending: DmRules = next.current;
        next.current = null;
        sent.current = sending;
        const rule = ruleFor(sending);
        await updateDmUserStatus(address, rule, rule === DmDisableStatus.ACTIVE_ALL ? DmAction.Enable : DmAction.Disable, sending.fee);
        await patchUser((prev: any) => ({
          dmSettings: { ...(prev?.dmSettings || {}), address, disables: [rule], perMessageFee: sending.fee },
        }) as any).catch(() => {});
      }
    } catch (error) {
      next.current = null;
      toastError(error, t("settings.failedUpdateDmPrefs"));
    } finally {
      running.current = false;
      setWanted(null);
    }
  }, [address, patchUser, t]);

  const typedFee = Number(fee || 0);
  const canSaveFee = Number.isFinite(typedFee) && typedFee >= 0 && typedFee !== shown.fee && !feeSaving;

  return {
    dmsEnabled: shown.dmsEnabled,
    allowNew: shown.allowNew,
    /** Turning messages on lets new people in too, and off shuts both. */
    setDmsEnabled: (on: boolean) => void save({ ...shown, dmsEnabled: on, allowNew: on }),
    setAllowNew: (on: boolean) => void save({ ...shown, dmsEnabled: shown.dmsEnabled || on, allowNew: on }),
    fee,
    onChangeFee: (text: string) => setFee(text.replace(/[^0-9.]/g, "")),
    canSaveFee,
    feeSaving,
    // Android does not blur a field when its keyboard is closed with Back, so
    // saving on blur alone missed changes.
    saveFee: async () => {
      if (!canSaveFee) return;
      Keyboard.dismiss();
      setFeeSaving(true);
      try { await save({ ...shown, fee: typedFee }); } finally { setFeeSaving(false); }
    },
  };
}
