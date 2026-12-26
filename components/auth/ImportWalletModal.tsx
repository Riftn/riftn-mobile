import { useTranslation as _useCopy } from 'react-i18next';
import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Alert, View, Text, ScrollView, StyleSheet, useWindowDimensions } from "react-native";
import GlassModal from "../ui/GlassModal";
import {
  AuthButton,
  AuthDivider,
  AuthErrorNotice,
  AuthField,
  AuthIconButton,
  AuthTextButton,
  authColors,
  authText,
} from "./AuthControls";
import { deriveAddressFromPrivateKey } from "../../libs/wallet.utils";
import { importSecretKind, privateKeyFromImportSecret } from "../../libs/wallet-core/derive";
import { listLocalAccounts, removeLocalAccount, LocalAccount, getPrivateKeyForAddress, upsertLocalAccount } from "../../libs/wallets.local";
import { isWalletSignupBlocked, reportProfileMoved, reportWalletSignupBlocked } from "../../libs/walletSignupGate";
import { miniAddress } from "../../libs/strings.util";
import * as Clipboard from "expo-clipboard";
import { openInApp } from "../../libs/links.utils";
import { WEBSITE_LINK } from "../../config";
import { ChainId } from "../../config/constants";
import { SUPPORTED_NETWORKS } from "../../config/web3.constants";
import { createLocalEip1193Provider } from "../../services/localwallet.provider";
import { setSigningProvider, setEoaSigningProvider, clearSigningProvider } from "../../libs/provider.registry";
import { useAuthState, useAuthActions } from "../../context/AuthContext";
import { toastInfo, toastWarning } from "../../libs";
import { getPreferredChainId } from "../../libs/auth.utils";
import { useTranslation } from "react-i18next";
import { useSecureScreen } from "../../hooks/useSecureScreen";
import { errorLine } from "../../libs/friendly-error";

export interface ImportWalletModalProps {
  visible: boolean;
  onClose: () => void;
}

const TARGET_CHAIN_ID = ChainId.BASE_MAINNET;

const ImportWalletModal: React.FC<ImportWalletModalProps> = memo(
  ({ visible, onClose }) => {
  const { t: _copy } = _useCopy();
    const { t } = useTranslation();
    const LIST_MAX_HEIGHT = Math.round(useWindowDimensions().height * 0.45);
    const { isLoading: authLoading, needsUsername } = useAuthState();
    const { signInWithWallet } = useAuthActions();
    const [secretInput, setSecretInput] = useState<string>("");
    const [showPk, setShowPk] = useState<boolean>(false);
    useSecureScreen(visible, "import-wallet-modal");
    const [isImporting, setIsImporting] = useState<boolean>(false);
  const [accounts, setAccounts] = useState<LocalAccount[]>([]);
  const [clipboardPk, setClipboardPk] = useState<string | null>(null);
  // Errors render inside the sheet: on Android a toast is drawn under the
  // sheet's Dialog window, so a failed import used to look like nothing.
  const [error, setError] = useState<string | null>(null);

    const busy = (authLoading || isImporting) && !needsUsername;

    const refresh = useCallback(async () => {
      const list = await listLocalAccounts();
      setAccounts(list);
    }, []);

    useEffect(() => {
      if (visible) refresh();
    }, [visible, refresh]);

    // One field for either a 12/24-word recovery phrase or a private key.
    // A phrase is turned into its key at import time and then goes down the
    // exact same key path.
    const validatePk = useCallback((secret: string) => importSecretKind(secret) !== null, []);

    const isPkValid = useMemo(
      () => validatePk(secretInput),
      [secretInput, validatePk]
    );

    useEffect(() => {
      let mounted = true;
      const run = async () => {
        if (!visible) {
          setClipboardPk(null);
          return;
        }
        // Only check whether there is something to paste. Reading the
        // pasteboard here fired the iOS paste-permission alert and the
        // Android "pasted from" toast the moment the sheet opened; the actual
        // read now happens on the Paste tap.
        try {
          const has = await Clipboard.hasStringAsync();
          if (mounted) setClipboardPk(has ? "pending" : null);
        } catch {
          if (mounted) setClipboardPk(null);
        }
      };
      run();
      return () => {
        mounted = false;
      };
    }, [visible, validatePk]);

    const handleImport = useCallback(async () => {
      if (!isPkValid) {
        if (secretInput.trim()) setError(t("auth.invalidImportSecret"));
        return;
      }
      // Declared out here so the catch can roll back a persisted account.
      let address: string | undefined;
      try {
        setIsImporting(true);
        setError(null);
        let privateKey: string;
        try {
          privateKey = privateKeyFromImportSecret(secretInput);
        } catch {
          throw new Error(t("auth.invalidImportSecret"));
        }
        address = deriveAddressFromPrivateKey(privateKey)?.toLowerCase();
        if (!address) throw new Error(t("auth.invalidPrivateKey"));
        // Choose preferred chain (fallback to Base) for local EIP-1193 provider
        const preferred = await getPreferredChainId();
        const effectiveChainId = preferred ?? TARGET_CHAIN_ID;
        const net = SUPPORTED_NETWORKS[effectiveChainId] || SUPPORTED_NETWORKS[ChainId.BASE_MAINNET];
        const rpcUrl = net?.rpcUrls?.[0] || SUPPORTED_NETWORKS[ChainId.BASE_MAINNET]?.rpcUrls?.[0] || "https://mainnet.base.org";
        const chainIdHex = (net?.chainId as string) || ('0x' + Number(effectiveChainId).toString(16)) || "0x2105";
        const localProvider = createLocalEip1193Provider({ privateKey, rpcUrl, chainIdHex });
        setSigningProvider(localProvider);
        setEoaSigningProvider(localProvider);
        try {
            // Persist the address + private key immediately; username will be added later in AuthContext
            await upsertLocalAccount({
              address,
              privateKey,
              recoveryPhrase: importSecretKind(secretInput) === "phrase" ? secretInput : undefined,
            });
          await signInWithWallet(address, effectiveChainId, privateKey);
          // Local account persistence will occur centrally after username is available
          toastInfo(t("auth.walletImported"));
          setSecretInput("");
          await refresh();
          onClose();
        } finally {
          clearSigningProvider();
        }
      } catch (e: any) {
        // A wallet the server refused to open an account for must not be left
        // sitting in the device's local account list with its private key —
        // the import is persisted before sign-in so the signer is available,
        // which means a refusal has to undo it.
        if (address && isWalletSignupBlocked(e)) {
          await removeLocalAccount(address).catch(() => {});
        }
        if (!reportWalletSignupBlocked(e) && !reportProfileMoved(e)) {
          setError(errorLine(e, t("auth.couldNotImportWallet")));
        }
      } finally {
        setIsImporting(false);
      }
    }, [isPkValid, secretInput, refresh, signInWithWallet, onClose]);

    const handleUse = useCallback(
      async (address: string) => {
        try {
          setIsImporting(true);
        setError(null);
          const pk = await getPrivateKeyForAddress(address, {
            purpose: t("auth.unlockToUse"),
            onUnverified: () =>
              toastWarning(
                t("auth.noScreenLock"),
              ),
          });
          if (!pk) {
            setError(
              t("auth.noStoredKey")
            );
            return;
          }
          const preferred = await getPreferredChainId();
          const effectiveChainId = preferred ?? TARGET_CHAIN_ID;
          const net = SUPPORTED_NETWORKS[effectiveChainId] || SUPPORTED_NETWORKS[ChainId.BASE_MAINNET];
          const rpcUrl = net?.rpcUrls?.[0] || SUPPORTED_NETWORKS[ChainId.BASE_MAINNET]?.rpcUrls?.[0] || "https://mainnet.base.org";
          const chainIdHex = (net?.chainId as string) || ('0x' + Number(effectiveChainId).toString(16)) || "0x2105";
          const localProvider = createLocalEip1193Provider({ privateKey: pk, rpcUrl, chainIdHex });
          setSigningProvider(localProvider);
          setEoaSigningProvider(localProvider);
          try {
            await signInWithWallet(address, effectiveChainId, pk);
            // Ensure the account is persisted with its private key (idempotent)
            await upsertLocalAccount({ address, privateKey: pk });
            onClose();
          } finally {
            clearSigningProvider();
          }
        } catch (e: any) {
          if (!reportWalletSignupBlocked(e)) {
            setError(errorLine(e, t("auth.failedToUseAccount")));
          }
        } finally {
          setIsImporting(false);
        }
      },
      [signInWithWallet, onClose]
    );

    const handleDelete = useCallback(
      async (address: string) => {
        try {
          await removeLocalAccount(address);
          await refresh();
        } catch (e) {
          // no-op
        }
      },
      [refresh]
    );

    return (
      <GlassModal
        visible={visible}
        onClose={onClose}
        presentation="center"
        blurIntensity={50}
        dismissible={!busy}
        scrollable
      >
        <View style={styles.sheet}>
          <Text style={authText.modalTitle}>{t("auth.importWallet")}</Text>
          <Text style={[authText.caption, { marginTop: 8, marginBottom: 20 }]}>{t("auth.importSecretPlaceholder")}</Text>

          <AuthField
            label={t("walletSetup.recoveryPhraseLabel")}
            value={secretInput}
            onChangeText={(v) => {
              setSecretInput(v);
              if (error) setError(null);
            }}
            placeholder={t("auth.importSecretPlaceholder")}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
            secureTextEntry={!showPk}
            importantForAutofill="no"
            autoComplete="off"
            trailing={
              <AuthIconButton
                icon={showPk ? "eye-off-outline" : "eye-outline"}
                onPress={() => setShowPk((s) => !s)}
                accessibilityLabel={showPk ? t("auth.hidePrivateKey") : t("auth.showPrivateKey")}
              />
            }
          />
          {clipboardPk && !secretInput ? (
            <AuthTextButton
              label={t("auth.pasteFromClipboard")}
              onPress={async () => {
                try {
                  const clip = (await Clipboard.getStringAsync())?.trim();
                  if (clip && validatePk(clip)) {
                    setSecretInput(importSecretKind(clip) === "key" && !clip.startsWith("0x") ? `0x${clip}` : clip);
                  } else {
                    setClipboardPk(null);
                  }
                } catch {
                  setClipboardPk(null);
                }
              }}
              tone="default"
              align="end"
            />
          ) : null}
          <AuthErrorNotice message={error} style={{ marginBottom: 12 }} />
          <AuthButton
            variant="primary"
            icon="key"
            label={t("wallet.import")}
            onPress={handleImport}
            disabled={!secretInput.trim()}
            loading={busy}
            style={{ marginTop: 12 }}
          />

          <AuthDivider label={t("auth.accountsOnDevice")} />

          {accounts.length === 0 ? (
            <Text style={[authText.caption, { textAlign: "center", marginBottom: 12 }]}>
              {t("auth.noImportedAccounts")}
            </Text>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: LIST_MAX_HEIGHT }}
              contentContainerStyle={{ paddingBottom: 12 }}
            >
              {accounts.map((item) => (
                <View key={item.address} style={styles.accountRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.accountName}>
                      {item.username || t("auth.importedAccount")}
                    </Text>
                    <Text style={authText.caption}>{miniAddress(item.address)}</Text>
                  </View>
                  <View style={styles.accountActions}>
                    <AuthButton
                      label={t("auth.use")}
                      onPress={() => handleUse(item.address)}
                      disabled={busy}
                      style={styles.useButton}
                      accessibilityLabel={t("auth.useAccount", { name: item.username || miniAddress(item.address) })}
                    />
                    <AuthIconButton
                      icon="trash-outline"
                      onPress={() => Alert.alert(
                        t("auth.removeAccount", { name: item.username || miniAddress(item.address) }),
                        t("auth.removeAccountWarning"),
                        [
                          { text: t("common.cancel"), style: "cancel" },
                          { text: t("common.remove"), style: "destructive", onPress: () => void handleDelete(item.address) },
                        ],
                      )}
                      disabled={busy}
                      accessibilityLabel={t("auth.removeAccount", { name: item.username || miniAddress(item.address) })}
                    />
                  </View>
                </View>
              ))}
            </ScrollView>
          )}

          <Text style={[authText.caption, { textAlign: "center", marginTop: 16 }]}>{_copy("copy.cc4b56f61014", { defaultValue: "Learn more at" })}{" "}
            <Text style={styles.link} onPress={() => openInApp(WEBSITE_LINK)}>{_copy("copy.ca7842e53ac8", { defaultValue: "riftn.com" })}</Text>
          </Text>
        </View>
      </GlassModal>
      );
    }
  );

ImportWalletModal.displayName = "ImportWalletModal";

const styles = StyleSheet.create({
  sheet: {
    maxHeight: "90%",
    padding: 24,
  },
  link: {
    color: authColors.label,
    textDecorationLine: "underline",
  },
  accountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: authColors.hairline,
  },
  accountName: {
    color: authColors.label,
    fontSize: 14,
    fontWeight: "500",
  },
  accountActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  useButton: {
    width: "auto",
    minHeight: 44,
    paddingHorizontal: 16,
  },
});

export default ImportWalletModal;
