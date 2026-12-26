import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useAuthActions, useProvider } from "../context/AuthContext";
import { isSolanaChain } from "../config/solana.constants";
import { getSolanaAddress, getSolanaMintStatus } from "../services/solana.service";
import { toastError } from "../libs/toast";

/** Right after the app opens the wallet has no chain yet. That is not the wrong
    chain, so wait for it. A switch goes through the same state. */
export function isWalletStarting(wallet: Pick<ReturnType<typeof useProvider>, "chainId" | "providerStatus" | "isSwitchingChain">) {
  return !wallet.isSwitchingChain && wallet.providerStatus === "initializing" && wallet.chainId === undefined;
}

/** Gets the wallet onto the chain chosen in Settings while the composer is
    open. The composer stays usable meanwhile: only posting waits for `ready`. */
export function usePostingChain(preferredChainId: number, needsWallet: boolean) {
  const { t } = useTranslation();
  const { switchChain } = useAuthActions();
  const wallet = useProvider();
  const { chainId: activeChainId, isSwitchingChain } = wallet;
  const [chainId, setChainId] = useState<number | undefined>(undefined);
  const [solanaAddress, setSolanaAddress] = useState<string | null>(null);
  const starting = needsWallet && !isSolanaChain(preferredChainId) && isWalletStarting(wallet);
  // Provider updates during a switch must not start another switch or cancel
  // the readiness check. Read the latest wallet when focus/preference changes.
  const walletRef = useRef({ activeChainId, switchChain });
  walletRef.current = { activeChainId, switchChain };

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    setChainId(undefined);
    // A quote or an off-chain post is authenticated by the account session.
    // Merely opening that composer must not unlock or switch a wallet.
    if (!needsWallet) {
      setSolanaAddress(null);
      setChainId(preferredChainId);
      return () => { cancelled = true; };
    }
    if (starting) return () => { cancelled = true; };
    const prepareChain = async () => {
      if (isSolanaChain(preferredChainId)) {
        const addr = await getSolanaAddress();
        if (cancelled) return;
        if (!addr) {
          toastError(t("upload.solanaUnavailable"));
          return;
        }
        const status = await getSolanaMintStatus().catch(() => null);
        if (cancelled) return;
        if (status?.mintingEnabled === false) {
          toastError(status.message || t("upload.solanaTempUnavailable"));
          return;
        }
        setSolanaAddress(addr);
      } else {
        setSolanaAddress(null);
        const latest = walletRef.current;
        if (preferredChainId !== latest.activeChainId) await latest.switchChain(preferredChainId, { quiet: true });
      }
      if (!cancelled) setChainId(preferredChainId);
    };
    void prepareChain().catch(() => {
      if (!cancelled) toastError(t("copy.f0ed7becd58e", { defaultValue: "Could not switch to your posting chain. Choose a chain in Settings and try again." }));
    });
    return () => { cancelled = true; };
  }, [preferredChainId, needsWallet, starting, t]));

  const ready = !needsWallet || !isSwitchingChain && chainId === preferredChainId && (
    isSolanaChain(preferredChainId) ? !!solanaAddress : activeChainId === preferredChainId
  );
  return { ready, solanaAddress, setSolanaAddress };
}
