import React from "react";
import { useTranslation as _useCopy } from "react-i18next";
import { Text, View, TouchableOpacity, Pressable, ActivityIndicator } from "react-native";
import GlassModal from "../ui/GlassModal";
import Icon, { type IconName } from "../ui/Icon";

export type ConfirmModalProps = {
  visible: boolean;
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
  confirmIcon?: IconName;
  error?: string;
  confirmKind?: "primary" | "danger" | "neutral";
  /** Keeps the confirm button off until something in `children` is answered. */
  confirmDisabled?: boolean;
  /** Extra choices between the words and the buttons. */
  children?: React.ReactNode;
};

const kindBg: Record<NonNullable<ConfirmModalProps["confirmKind"]>, string> = {
  primary: "bg-theme-accent",
  danger: "",
  neutral: "bg-theme-neutrals-700",
};

// Danger is a solid red key that deepens while pressed and while busy. Written
// as hsla so the System Light tone pass leaves the white label alone.
const DANGER_FILL = "#DC2626";
const DANGER_FILL_DEEP = "#991B1B";

// Near-white accent fill needs dark content; dark fills keep white content.
const kindContent: Record<NonNullable<ConfirmModalProps["confirmKind"]>, string> = {
  primary: "#09090B",
  danger: "hsla(0,0%,100%,1)",
  neutral: "#FFFFFF",
};

const ConfirmModal: React.FC<ConfirmModalProps> = ({
  visible,
  title,
  description,
  confirmText,
  cancelText,
  onConfirm,
  onCancel,
  loading,
  confirmIcon,
  error,
  confirmKind = "primary",
  confirmDisabled,
  children,
}) => {
  const { t: _copy } = _useCopy();
  return (
    <GlassModal visible={visible} onClose={onCancel} dismissible={!loading} presentation="center" backdropScope="panel">
      <View className="px-5 py-5" accessibilityViewIsModal>
        <Text className="text-theme-neutrals-100 text-lg font-bold" accessibilityRole="header">{title}</Text>
        {!!description && (
          <Text className="text-theme-neutrals-300 text-sm mt-2">{description}</Text>
        )}
        {!!error && (
          <Text className="text-theme-neutrals-100 text-sm mt-2" accessibilityRole="alert" accessibilityLiveRegion="polite">
            {error}
          </Text>
        )}
        {children}
        <View className="flex-row flex-wrap justify-end gap-2 mt-5">
          <TouchableOpacity
            className="min-h-[44px] justify-center px-4 py-2 rounded-[10px] bg-theme-neutrals-700/70 active:opacity-80 disabled:opacity-60"
            accessibilityRole="button"
            onPress={onCancel}
            disabled={!!loading}
          >
            <Text className="text-theme-neutrals-100 text-sm font-semibold">{cancelText ?? _copy("copy.19766ed6ccb2", { defaultValue: "Cancel" })}</Text>
          </TouchableOpacity>
          {confirmKind === "danger" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !!loading || !!confirmDisabled, busy: !!loading }}
              onPress={onConfirm}
              disabled={!!loading || !!confirmDisabled}
            >
              {({ pressed }) => (
                <View
                  className="min-h-[44px] flex-row items-center gap-2 px-4 py-2 rounded-[10px]"
                  style={{ backgroundColor: pressed || loading ? DANGER_FILL_DEEP : DANGER_FILL, opacity: confirmDisabled && !loading ? 0.45 : 1 }}
                >
                  {loading ? <ActivityIndicator size="small" color={kindContent.danger} /> :
                    confirmIcon && <Icon name={confirmIcon} size={18} color={kindContent.danger} />}
                  <Text className="text-sm font-semibold" style={{ color: kindContent.danger }}>
                    {confirmText ?? _copy("copy.eebdd24a77d9", { defaultValue: "Confirm" })}
                  </Text>
                </View>
              )}
            </Pressable>
          ) : (
            <TouchableOpacity
              className={`${kindBg[confirmKind]} disabled:opacity-60 min-h-[44px] flex-row items-center gap-2 px-4 py-2 rounded-[10px] active:opacity-80`}
              accessibilityRole="button"
              accessibilityState={{ disabled: !!loading || !!confirmDisabled, busy: !!loading }}
              onPress={onConfirm}
              disabled={!!loading || !!confirmDisabled}
            >
              {loading ? <ActivityIndicator size="small" color={kindContent[confirmKind]} /> :
                confirmIcon && <Icon name={confirmIcon} size={18} color={kindContent[confirmKind]} />}
              <Text className="text-sm font-semibold" style={{ color: kindContent[confirmKind] }}>
                {confirmText ?? _copy("copy.eebdd24a77d9", { defaultValue: "Confirm" })}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </GlassModal>
  );
};

export default ConfirmModal;
