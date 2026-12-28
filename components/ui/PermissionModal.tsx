import { useTranslation as _useCopy } from 'react-i18next';
import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import GlassModal from "./GlassModal";
import { useLingering } from "../../hooks/useLingering";
import { KitButton } from "../page/PageKit";


export type PermissionModalConfig = {
  title: string;
  message: string;
};

/** Resolve callback from the show* promise */
type Resolver<T> = (value: T) => void;


type ShowRationaleFn = (config: PermissionModalConfig) => Promise<boolean>;
type ShowSettingsFn = (config: PermissionModalConfig) => Promise<void>;

let _showRationale: ShowRationaleFn | null = null;
let _showSettings: ShowSettingsFn | null = null;

/**
 * Static imperative API — call from any file, no React needed.
 */
export const PermissionModal = {
  /** Pre-permission rationale. Resolves `true` if user taps "Continue". */
  showRationale: (config: PermissionModalConfig): Promise<boolean> => {
    if (!_showRationale) {
      console.warn("[PermissionModal] Provider not mounted — falling back to auto-continue");
      return Promise.resolve(true);
    }
    return _showRationale(config);
  },

  /** Permanently-denied variant with "Open Settings" CTA. */
  showSettings: (config: PermissionModalConfig): Promise<void> => {
    if (!_showSettings) {
      console.warn("[PermissionModal] Provider not mounted — skipping settings modal");
      return Promise.resolve();
    }
    return _showSettings(config);
  },
};


type ModalState =
  | { mode: "hidden" }
  | { mode: "rationale"; config: PermissionModalConfig; resolve: Resolver<boolean> }
  | { mode: "settings"; config: PermissionModalConfig; resolve: Resolver<void> };

const PermissionModalProvider: React.FC = memo(() => {
  const { t: _copy } = _useCopy();
  const [state, setState] = useState<ModalState>({ mode: "hidden" });
  /** Guard against stale resolves after unmount */
  const mountedRef = useRef(true);

  // Register the static bridge on mount
  useEffect(() => {
    _showRationale = (config) =>
      new Promise<boolean>((resolve) => {
        setState({ mode: "rationale", config, resolve });
      });

    _showSettings = (config) =>
      new Promise<void>((resolve) => {
        setState({ mode: "settings", config, resolve });
      });

    return () => {
      mountedRef.current = false;
      _showRationale = null;
      _showSettings = null;
    };
  }, []);


  const dismiss = useCallback(() => {
    if (state.mode === "rationale") state.resolve(false);
    if (state.mode === "settings") state.resolve();
    setState({ mode: "hidden" });
  }, [state]);

  const handleContinue = useCallback(() => {
    if (state.mode === "rationale") state.resolve(true);
    setState({ mode: "hidden" });
  }, [state]);

  const handleOpenSettings = useCallback(async () => {
    // Import lazily to avoid circular deps — permissions.util exports openAppSettings
    const { openAppSettings } = require("../../libs/permissions.util");
    await openAppSettings();
    if (state.mode === "settings") state.resolve();
    if (mountedRef.current) setState({ mode: "hidden" });
  }, [state]);


  // Kept a moment after it hides, so the card fades out with its words.
  const shown = useLingering(state.mode === "hidden" ? null : state);
  if (!shown) return null;

  const { config } = shown;
  const isSettings = shown.mode === "settings";

  return (
    <GlassModal
      visible={state.mode !== "hidden"}
      onClose={dismiss}
      presentation="center"
      surface="theme"
    >
      <View style={{ padding: 20, gap: 16 }}>
        <View style={{ gap: 6 }}>
          <Text className="text-white text-lg font-bold">{config.title}</Text>
          <Text className="text-theme-neutrals-400 text-sm leading-5">{config.message}</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <KitButton fit style={{ flex: 1 }} variant="quiet" onPress={dismiss}
            label={isSettings ? _copy("copy.19766ed6ccb2", { defaultValue: "Cancel" }) : _copy("copy.ccb4c324f516", { defaultValue: "Not now" })} />
          <KitButton fit style={{ flex: 1 }} onPress={isSettings ? handleOpenSettings : handleContinue}
            label={isSettings ? _copy("copy.3f940108cb1e", { defaultValue: "Open settings" }) : _copy("copy.31fbef162594", { defaultValue: "Continue" })} />
        </View>
      </View>
    </GlassModal>
  );
});

PermissionModalProvider.displayName = "PermissionModalProvider";

export default PermissionModalProvider;
