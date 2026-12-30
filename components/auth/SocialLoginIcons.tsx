import React, { useEffect, useState } from "react";
import { TouchableOpacity, StyleSheet, Text, View, ActivityIndicator, Keyboard } from "react-native";
import Icon from "../ui/Icon";
import { SvgXml } from "react-native-svg";
import { useTranslation } from "react-i18next";
import EmailLoginFlow from "./EmailLoginFlow";
import PhoneLoginFlow from "./PhoneLoginFlow";
import PasskeyLoginFlow from "./PasskeyLoginFlow";
import ImportWalletModal from "./ImportWalletModal";
import { AuthButton, authColors, AUTH_DISABLED_OPACITY, AUTH_RADIUS } from "./AuthControls";
import { isWalletConnectAvailable } from "../../config/reown.config";
import { isPasskeyLoginAvailable } from "../../services/auth/passkeyAuth.service";

const googleIcon = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.47 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
</svg>`;

const appleIcon = (color: string) => `<svg viewBox='0 0 24 24' fill='none' xmlns='http://www.w3.org/2000/svg'>
  <path fill='${color}' d='M16.365 1.43c0 1.14-.462 2.15-1.217 2.905-.831.83-2.19 1.47-3.29 1.38-.135-1.09.42-2.24 1.16-2.98.83-.85 2.26-1.48 3.347-1.305ZM20.9 17.19c-.5 1.16-.74 1.68-1.39 2.7-.9 1.42-2.17 3.19-3.75 3.2-1.4.02-1.76-.92-3.66-.91-1.9.01-2.3.93-3.7.92-1.58-.02-2.78-1.62-3.68-3.03-2.53-3.96-2.8-8.6-1.24-11.07 1.11-1.76 2.86-2.79 4.51-2.79 1.68 0 2.73.94 4.12.94 1.35 0 2.16-.94 4.11-.94 1.47 0 3.03.8 4.14 2.18-3.64 2-3.05 7.21.55 8.8Z'/>
</svg>`;

// Telegram's mark as one path, so it takes the row's tint like Apple
// rather than bringing its own blue into a monochrome sheet.
export const telegramIcon = (color: string) => `<svg viewBox='0 0 24 24' fill='none' xmlns='http://www.w3.org/2000/svg'>
  <path fill='${color}' d='M21.94 4.6 18.63 20.2c-.25 1.1-.9 1.38-1.83.86l-5.05-3.72-2.44 2.35c-.27.27-.5.5-1.02.5l.36-5.14 9.36-8.46c.4-.36-.09-.56-.63-.2L6.01 13.67l-4.98-1.56c-1.08-.34-1.1-1.08.23-1.6l19.47-7.5c.9-.33 1.69.2 1.4 1.6Z'/>
</svg>`;

interface SocialLoginIconsProps {
  onGoogle: () => void;
  onApple: () => void;
  /**
   * Telegram sign-in remains visible when supplied. The sign-in action checks
   * the current bot configuration rather than hiding the option on a probe failure.
   */
  onTelegram?: () => void;
  /**
   * Passkey-only sign-in: the fingerprint/face passkey IS the account. The row
   * renders only when the platform can do passkeys (Android 9+ with Google
   * Play services, iOS 15+).
   */
  onPasskeySignIn?: () => void;
  onPasskeySignUp?: () => void;
  passkeyError?: string | null;
  passkeyNotSetUp?: boolean;
  onEmailSubmit: (email: string) => void;
  onPhoneSubmit: (phone: string) => void;
  onConnectWallet?: () => void;
  busyProvider?: string; // 'google' | 'apple' | 'email' | 'phone' | 'wallet' | 'passkey-signin' | 'passkey-signup'
  disabled?: boolean;
  /**
   * Passed straight to the two rows that expand into a text field. The host
   * screen owns the ScrollView, so only it can scroll a newly-revealed input
   * clear of the keyboard that input's own autoFocus just raised.
   */
  onFieldExpand?: (node: View | null) => void;
}

// Brand names stay as they are in every language.
const BRAND_NAMES = { google: "Google", apple: "Apple", telegram: "Telegram" } as const;

interface OptionDiscProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  active?: boolean;
  renderIcon: (color: string, size: number) => React.ReactNode;
  labelSize: number;
}

/**
 * One size for the whole row, small enough for its longest name. Worked out
 * here: with Android's own shrink-to-fit the names blinked off for a few
 * frames as the page opened, and the page moved up and down with them.
 */
const labelSizeFor = (labels: string[]) =>
  Math.max(9, Math.min(11, 92 / Math.max(...labels.map((l) => l.length))));

/** A square provider button with its label underneath. */
const OptionDisc: React.FC<OptionDiscProps> = ({ label, onPress, disabled, loading, active, renderIcon, labelSize }) => (
  <TouchableOpacity
    onPress={onPress}
    disabled={disabled || loading}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled: !!disabled, busy: !!loading, expanded: active }}
    hitSlop={6}
    activeOpacity={0.7}
    style={[styles.option, (disabled && !loading) && { opacity: AUTH_DISABLED_OPACITY }]}
  >
    <View style={[styles.disc, active && styles.discActive]}>
      {loading ? <ActivityIndicator size="small" color={authColors.label} /> : renderIcon(authColors.label, 22)}
    </View>
    <Text style={[styles.optionLabel, { fontSize: labelSize }]} numberOfLines={1}>{label}</Text>
  </TouchableOpacity>
);

/** Email-first sign-in options with alternate provider buttons. */
export const SocialLoginIcons: React.FC<SocialLoginIconsProps> = ({
  onGoogle,
  onApple,
  onTelegram,
  onPasskeySignIn,
  onPasskeySignUp,
  passkeyError,
  passkeyNotSetUp,
  onEmailSubmit,
  onPhoneSubmit,
  onConnectWallet,
  busyProvider,
  disabled,
  onFieldExpand,
}) => {
  const { t } = useTranslation();
  const passkeyReady = !!onPasskeySignIn && !!onPasskeySignUp && isPasskeyLoginAvailable();

  // The selected method replaces the email form above the provider row.
  const [openFlow, setOpenFlow] = useState<"phone" | "passkey" | "wallet" | null>(null);
  const toggleFlow = (flow: "phone" | "passkey" | "wallet") => {
    if (flow !== "phone" || openFlow === flow) Keyboard.dismiss();
    setOpenFlow((f) => (f === flow ? null : flow));
  };
  // "I already have an account" was tapped: Bio offers sign-in again.
  const [hasAccount, setHasAccount] = useState(false);
  const [importVisible, setImportVisible] = useState(false);
  const [importUsed, setImportUsed] = useState(false);
  useEffect(() => { if (importVisible) setImportUsed(true); }, [importVisible]);

  const names = {
    phone: t("loginStack.phone", "Phone"),
    bio: t("loginStack.fingerprint", "Bio"),
    wallet: t("nav.wallet", "Wallet"),
    email: t("loginStack.email", "Email"),
  };
  const labelSize = labelSizeFor([...Object.values(BRAND_NAMES), ...Object.values(names)]);

  // The open method's disc turns into Email, so the row keeps the same
  // shape and switching back is the same tap in the same place.
  const emailDisc = (
    <OptionDisc
      labelSize={labelSize}
      label={names.email}
      onPress={() => { Keyboard.dismiss(); setOpenFlow(null); }}
      disabled={disabled}
      renderIcon={(c, sz) => <Icon name="Mail" color={c} size={sz - 2} />}
    />
  );
  return (
    <View style={{ width: "100%", gap: 18 }}>
      <View style={{ minHeight: 124, gap: 8 }}>
      {openFlow === null && <EmailLoginFlow
        startOpen
        onSubmit={(_provider, email) => {
          if (email) onEmailSubmit(email);
        }}
        loading={busyProvider === "email"}
        disabled={disabled}
        onExpand={onFieldExpand}
      />}
      {openFlow === "phone" && (
        <PhoneLoginFlow startOpen onSubmit={onPhoneSubmit} loading={busyProvider === "phone"} disabled={disabled} onExpand={onFieldExpand} />
      )}
      {openFlow === "wallet" && (
        <View style={{ gap: 10 }}>
          {onConnectWallet && isWalletConnectAvailable && (
            <AuthButton icon="Wallet" label={t("loginModal.connectWallet", "Connect wallet")} onPress={onConnectWallet} disabled={disabled} loading={busyProvider === "Wallet"} />
          )}
          <AuthButton icon="KeyRound" label={t("auth.importWallet", "Import wallet")} onPress={() => setImportVisible(true)} disabled={disabled} />
        </View>
      )}
      {openFlow === "passkey" && passkeyReady && (
        <PasskeyLoginFlow startOpen compact onSignIn={() => { setHasAccount(false); onPasskeySignIn!(); }} onSignUp={onPasskeySignUp!} busy={busyProvider === "passkey-signin" ? "signin" : busyProvider === "passkey-signup" ? "signup" : null} disabled={disabled} error={passkeyError} notSetUp={passkeyNotSetUp && !hasAccount} onHaveAccount={() => { setHasAccount(true); setOpenFlow(null); }} />
      )}
      </View>

      <View style={styles.divider}>
        <View style={styles.rule} />
        <Text style={styles.dividerText}>{t("loginStack.orContinueWith", "or continue with")}</Text>
        <View style={styles.rule} />
      </View>

      <View style={styles.row}>
        <OptionDisc
          labelSize={labelSize}
          label={BRAND_NAMES.google}
          onPress={onGoogle}
          disabled={disabled}
          loading={busyProvider === "google"}
          renderIcon={(_, sz) => <SvgXml xml={googleIcon} width={sz} height={sz} />}
        />
        <OptionDisc
          labelSize={labelSize}
          label={BRAND_NAMES.apple}
          onPress={onApple}
          disabled={disabled}
          loading={busyProvider === "apple"}
          renderIcon={(c, sz) => <SvgXml xml={appleIcon("currentColor")} color={c} width={sz} height={sz} />}
        />
        {openFlow === "phone" ? emailDisc : (
          <OptionDisc
            labelSize={labelSize}
            label={names.phone}
            onPress={() => toggleFlow("phone")}
            disabled={disabled}
            loading={busyProvider === "phone"}
            renderIcon={(c, sz) => <Icon name="Phone" color={c} size={sz - 2} />}
          />
        )}
        {passkeyReady && (openFlow === "passkey" ? emailDisc : (
          <OptionDisc
            labelSize={labelSize}
            label={names.bio}
            onPress={() => toggleFlow("passkey")}
            disabled={disabled}
            loading={busyProvider === "passkey-signin" || busyProvider === "passkey-signup"}
            renderIcon={(c, sz) => <Icon name="Fingerprint" color={c} size={sz} />}
          />
        ))}
        {onTelegram && (
          <OptionDisc
            labelSize={labelSize}
            label={BRAND_NAMES.telegram}
            onPress={onTelegram}
            disabled={disabled}
            loading={busyProvider === "telegram"}
            renderIcon={(c, sz) => <SvgXml xml={telegramIcon("currentColor")} color={c} width={sz} height={sz} />}
          />
        )}
        {/* One way in for every wallet: connect one or import a key, both
            under this button. */}
        {openFlow === "wallet" ? emailDisc : (
          <OptionDisc
            labelSize={labelSize}
            label={names.wallet}
            onPress={() => toggleFlow("wallet")}
            disabled={disabled}
            loading={busyProvider === "wallet"}
            renderIcon={(c, sz) => <Icon name="Wallet" color={c} size={sz - 2} />}
          />
        )}
      </View>

      {/* Built on first use: a closed native Modal still costs a mount in
          the frame the sign-in sheet opens on. */}
      {(importVisible || importUsed) && <ImportWalletModal visible={importVisible} onClose={() => setImportVisible(false)} />}
    </View>
  );
};

const styles = StyleSheet.create({
  divider: { flexDirection: "row", alignItems: "center", gap: 12 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: authColors.hairline },
  dividerText: { color: authColors.subtle, fontSize: 12, fontWeight: "500" },
  row: { width: "100%", flexDirection: "row", gap: 8 },
  option: { flex: 1, alignItems: "center", gap: 6, minWidth: 0 },
  disc: {
    width: "100%",
    maxWidth: 48,
    aspectRatio: 1,
    borderRadius: AUTH_RADIUS,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: authColors.surface,
    borderWidth: 1,
    borderColor: authColors.border,
  },
  discActive: { backgroundColor: authColors.surfacePressed, borderColor: authColors.label },
  optionLabel: { alignSelf: "stretch", marginHorizontal: -4, textAlign: "center", color: authColors.label, lineHeight: 15, fontWeight: "600" },
});

export default SocialLoginIcons;
