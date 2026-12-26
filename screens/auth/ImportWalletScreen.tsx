import { useTranslation as _useCopy } from 'react-i18next';
import React, { useState, useCallback, useMemo, useEffect } from "react";
import {
  Alert,
  View,
  Text,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
} from "react-native";
import PageSafeArea from "../../components/common/PageSafeArea";
import * as Clipboard from "expo-clipboard";
import { useAuthState, useAuthActions } from "../../context/AuthContext";
import { deriveAddressFromPrivateKey } from "../../libs/wallet.utils";
import { importSecretKind, privateKeyFromImportSecret } from "../../libs/wallet-core/derive";
import {
  upsertLocalAccount,
  listLocalAccounts,
  removeLocalAccount,
  getPrivateKeyForAddress,
  LocalAccount,
} from "../../libs/wallets.local";
import { miniAddress } from "../../libs/strings.util";
import { toastError, toastInfo, toastWarning } from "../../libs";
import { openInApp } from "../../libs/links.utils";
import { WEBSITE_LINK } from "../../config";
import { ChainId } from "../../config/constants";
import { SUPPORTED_NETWORKS } from "../../config/web3.constants";
import { createLocalEip1193Provider } from "../../services/localwallet.provider";
import {
  setSigningProvider,
  setEoaSigningProvider,
  clearSigningProvider,
} from "../../libs/provider.registry";
import { getPreferredChainId } from "../../libs/auth.utils";
import {
  AuthButton,
  AuthDivider,
  AuthField,
  AuthIconButton,
  AuthTextButton,
  authColors,
  authText,
} from "../../components/auth/AuthControls";
import ScreenHeader from "../../components/ScreenHeader";
import { useTranslation } from "react-i18next";
import { useSecureScreen } from "../../hooks/useSecureScreen";
import { useKeyboardOffset } from "../../hooks/useKeyboardLayout";

// 3D wallet image
const WALLET_3D_IMAGE = require("../../assets/onboarding/wallet-3d.png");

const TARGET_CHAIN_ID = ChainId.BASE_MAINNET;

interface ImportWalletScreenProps {
  navigation: any;
}

const ImportWalletScreen: React.FC<ImportWalletScreenProps> = ({
  navigation,
}) => {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const { isLoading: authLoading, needsUsername } = useAuthState();
  const { signInWithWallet } = useAuthActions();
  useSecureScreen(true, "import-wallet-screen");
  // The KeyboardAvoidingView's own layout y already includes ScreenHeader, so
  // the offset is only the root SafeAreaView's top inset, on both platforms.
  const keyboardOffset = useKeyboardOffset();

  // A 12/24-word recovery phrase or a private key; see handleImport.
  const [secretInput, setSecretInput] = useState("");
  const [showPk, setShowPk] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [accounts, setAccounts] = useState<LocalAccount[]>([]);
  const [clipboardPk, setClipboardPk] = useState<string | null>(null);

  const busy = (authLoading || isImporting) && !needsUsername;

  // Load accounts on mount
  const refresh = useCallback(async () => {
    const list = await listLocalAccounts();
    setAccounts(list);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const validatePk = useCallback((secret: string) => importSecretKind(secret) !== null, []);

  const isPkValid = useMemo(
    () => validatePk(secretInput),
    [secretInput, validatePk]
  );

  // Check clipboard for valid private key
  useEffect(() => {
    let mounted = true;
    // Only ask whether there is something to paste. Reading the clipboard on
    // open showed Android's "pasted from" toast and read whatever the person
    // last copied; the read now happens on the Paste tap, as in the modal.
    const checkClipboard = async () => {
      try {
        const has = await Clipboard.hasStringAsync();
        if (mounted) setClipboardPk(has ? "pending" : null);
      } catch {
        if (mounted) setClipboardPk(null);
      }
    };
    checkClipboard();
    return () => {
      mounted = false;
    };
  }, [validatePk]);

  const handlePasteFromClipboard = useCallback(async () => {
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
  }, [validatePk]);

  const handleImport = useCallback(async () => {
    if (!isPkValid) {
      if (secretInput.trim()) toastError(t("auth.invalidImportSecret"));
      return;
    }
    try {
      setIsImporting(true);
      // Keep the original phrase in protected storage alongside its signing key.
      let privateKey: string;
      try {
        privateKey = privateKeyFromImportSecret(secretInput);
      } catch {
        throw new Error(t("auth.invalidImportSecret"));
      }
      const address = deriveAddressFromPrivateKey(privateKey)?.toLowerCase();
      if (!address) throw new Error(t("auth.invalidPrivateKey"));

      const preferred = await getPreferredChainId();
      const effectiveChainId = preferred ?? TARGET_CHAIN_ID;
      const net =
        SUPPORTED_NETWORKS[effectiveChainId] ||
        SUPPORTED_NETWORKS[ChainId.BASE_MAINNET];
      const rpcUrl =
        net?.rpcUrls?.[0] ||
        SUPPORTED_NETWORKS[ChainId.BASE_MAINNET]?.rpcUrls?.[0] ||
        "https://mainnet.base.org";
      const chainIdHex =
        (net?.chainId as string) ||
        "0x" + Number(effectiveChainId).toString(16) ||
        "0x2105";

      const localProvider = createLocalEip1193Provider({
        privateKey,
        rpcUrl,
        chainIdHex,
      });
      setSigningProvider(localProvider);
      setEoaSigningProvider(localProvider);

      try {
        await upsertLocalAccount({
          address,
          privateKey,
          recoveryPhrase: importSecretKind(secretInput) === "phrase" ? secretInput : undefined,
        });
        await signInWithWallet(address, effectiveChainId, privateKey);
        toastInfo(t("auth.walletImported"));
        setSecretInput("");
        await refresh();
      } finally {
        clearSigningProvider();
      }
    } catch (e: any) {
      toastError(e, t("auth.couldNotImportWallet"));
    } finally {
      setIsImporting(false);
    }
  }, [isPkValid, secretInput, signInWithWallet, refresh]);

  const handleUseAccount = useCallback(
    async (address: string) => {
      try {
        setIsImporting(true);
        const pk = await getPrivateKeyForAddress(address, {
          purpose: t("auth.unlockToUse"),
          onUnverified: () =>
            toastWarning(t("auth.noScreenLock")),
        });
        if (!pk) {
          toastError(t("auth.noStoredKey"));
          return;
        }

        const preferred = await getPreferredChainId();
        const effectiveChainId = preferred ?? TARGET_CHAIN_ID;
        const net =
          SUPPORTED_NETWORKS[effectiveChainId] ||
          SUPPORTED_NETWORKS[ChainId.BASE_MAINNET];
        const rpcUrl =
          net?.rpcUrls?.[0] ||
          SUPPORTED_NETWORKS[ChainId.BASE_MAINNET]?.rpcUrls?.[0] ||
          "https://mainnet.base.org";
        const chainIdHex =
          (net?.chainId as string) ||
          "0x" + Number(effectiveChainId).toString(16) ||
          "0x2105";

        const localProvider = createLocalEip1193Provider({
          privateKey: pk,
          rpcUrl,
          chainIdHex,
        });
        setSigningProvider(localProvider);
        setEoaSigningProvider(localProvider);

        try {
          await signInWithWallet(address, effectiveChainId, pk);
          await upsertLocalAccount({ address, privateKey: pk });
        } finally {
          clearSigningProvider();
        }
      } catch (e: any) {
        toastError(e, t("auth.failedToUseAccount"));
      } finally {
        setIsImporting(false);
      }
    },
    [signInWithWallet]
  );

  const handleDeleteAccount = useCallback(
    async (address: string) => {
      try {
        await removeLocalAccount(address);
        await refresh();
      } catch {
        // no-op
      }
    },
    [refresh]
  );

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleLearnMore = useCallback(() => {
    openInApp(WEBSITE_LINK);
  }, []);

  return (
    <PageSafeArea className="bg-theme-neutrals-900">
      <ScreenHeader title={t("auth.importWallet")} onBackPress={handleGoBack} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={keyboardOffset}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          className="px-6"
        >
          {/* Wallet 3D Image */}
          <View className="items-center">
            <Image
              source={WALLET_3D_IMAGE}
              style={{ width: 180, height: 180 }}
              resizeMode="contain"
            />
          </View>

          {/* Header - overlaps with image shadow */}
          <View style={{ alignItems: "center", marginTop: -20, marginBottom: 24 }}>
            <Text style={[authText.title, { marginBottom: 8 }]}>
              {t("auth.importWallet")}
            </Text>
            <Text style={[authText.body, { textAlign: "center", paddingHorizontal: 8 }]}>
              {t("auth.importSecretPlaceholder")}
            </Text>
          </View>

          {/* Recovery phrase or private key */}
          <AuthField
            label={t("walletSetup.recoveryPhraseLabel")}
            value={secretInput}
            onChangeText={setSecretInput}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry={!showPk}
            importantForAutofill="no"
            autoComplete="off"
            placeholder={t("auth.importSecretPlaceholder")}
            editable={!busy}
            trailing={
              <AuthIconButton
                icon={showPk ? "eye-off-outline" : "eye-outline"}
                onPress={() => setShowPk(!showPk)}
                accessibilityLabel={showPk ? t("auth.hidePrivateKey") : t("auth.showPrivateKey")}
              />
            }
          />

          {/* Paste from clipboard */}
          {clipboardPk && !secretInput && (
            <AuthTextButton
              label={t("auth.pasteFromClipboard")}
              onPress={handlePasteFromClipboard}
              tone="default"
              align="end"
            />
          )}

          {/* Import Wallet Button */}
          <AuthButton
            variant="primary"
            label={t("auth.importWallet")}
            onPress={handleImport}
            disabled={!secretInput.trim()}
            loading={busy}
            style={{ marginTop: 16 }}
          />

          {/* Learn More Link */}
          <AuthTextButton
            label={t("auth.learnMoreAt")}
            onPress={handleLearnMore}
            style={{ marginTop: 8 }}
          />

          {/* Previously Imported Accounts */}
          {accounts.length > 0 && (
            <View style={{ marginTop: 8 }}>
              <AuthDivider label={t("auth.accountsOnDevice")} />

              {accounts.map((account) => (
                <View key={account.address} style={styles.accountRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.accountName}>
                      {account.username || t("auth.importedAccount")}
                    </Text>
                    <Text style={authText.caption}>{miniAddress(account.address)}</Text>
                  </View>
                  <View style={styles.accountActions}>
                    <AuthButton
                      label={t("auth.use")}
                      onPress={() => handleUseAccount(account.address)}
                      disabled={busy}
                      style={styles.useButton}
                      accessibilityLabel={_copy("copy.01acc2c0f94b", { defaultValue: "Use account {{value1}}", value1: account.username || miniAddress(account.address) })}
                    />
                    <AuthIconButton
                      icon="trash-outline"
                      onPress={() => Alert.alert(
                        t("auth.removeAccount", { name: account.username || miniAddress(account.address) }),
                        t("auth.removeAccountWarning"),
                        [
                          { text: t("common.cancel"), style: "cancel" },
                          { text: t("common.remove"), style: "destructive", onPress: () => void handleDeleteAccount(account.address) },
                        ],
                      )}
                      disabled={busy}
                      accessibilityLabel={_copy("copy.8456b09b5e76", { defaultValue: "Remove account {{value1}}", value1: account.username || miniAddress(account.address) })}
                    />
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* Spacer */}
          <View className="flex-1 min-h-[20px]" />
        </ScrollView>
      </KeyboardAvoidingView>
    </PageSafeArea>
  );
};

const styles = StyleSheet.create({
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

export default ImportWalletScreen;
