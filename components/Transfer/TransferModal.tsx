import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import { DhbCoin } from "../common/DhbCoin";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { View, Text, TouchableOpacity, TextInput, ActivityIndicator, FlatList } from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import GlassModal from "../ui/GlassModal";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useUser, useAuthActions, useProvider, User } from "../../context/AuthContext";
import { supportedTokens } from "../../config/constants";
import { useDebounceCallback } from "../../hooks/useDebounceCallback";
import { usersSearch } from "../../services/user.service";
import { getAvatarUrl } from "../../libs/misc";
import Avatar from "../common/Avatar";
import { truncateAddress } from "../../libs/strings.util";
import { useERC20Contract, useWeb3Provider } from "../../hooks/use-web3";
import { ethers } from "ethers";
import { toastError, toastSuccess } from "../../libs/toast";
import { parseTxError } from "../../libs/web3.util";
import { erc20TransferAA } from "../../libs/aa.write";
import AccentButtonGradient from "../ui/AccentButtonGradient";
import AddressInputTools from "../common/AddressInputTools";
import { sanitizeAmountInput } from "../../libs/amount-input";
import { formatNumber } from "../../libs/numbers.util";
import { useOpenedOnce } from "../ui/WhenOpened";

export interface TransferModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const TransferModal: React.FC<TransferModalProps> = ({
  open,
  onOpenChange,
}) => {
  const { t } = useTranslation();
  const user = useUser();
  const { requireAuth, patchUser } = useAuthActions();
  const { provider } = useProvider();
  const { chainId, account } = useWeb3Provider();
  const [amount, setAmount] = useSurfaceDraft<string>("components/Transfer/TransferModal.tsx:amount", "");
  const [query, setQuery] = useSurfaceDraft<string>("components/Transfer/TransferModal.tsx:query", "");
  const [loading, setLoading] = useState<boolean>(false);
  const [results, setResults] = useState<User[]>([]);
  const [recipient, setRecipient] = useState<User | null>(null);
  const [sending, setSending] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [showResults, setShowResults] = useState<boolean>(false);
  const searchIdRef = useRef<number>(0);
  const [recipientFromAddress, setRecipientFromAddress] =
    useState<boolean>(false);

  const selectedLabel = useMemo(() => {
    if (!recipient) return "";
    const addr = (recipient.walletAddress ||
      (recipient as any).address) as string;
    return (
      recipient.username ||
      (recipient as any).displayName ||
      truncateAddress(addr)
    );
  }, [recipient]);

  const dhbMeta = useMemo(() => {
    if (!chainId) return undefined;
    return supportedTokens.find(
      (t) => t.chainId === chainId && t.symbol === "DHB"
    );
  }, [chainId]);
  const tokenAddress = dhbMeta?.address;
  const tokenDecimals = dhbMeta?.decimals || 18;
  const tokenContract = useERC20Contract(tokenAddress);
  // console.log("[TransferModal] tokenContract", { tokenContract });
  const balance = (user?.tokenBalances?.DHB ?? 0) as number;
  const numericAmount = Number(amount) || 0;
  const insufficient = numericAmount > balance;
  // Debounced user search
  const performSearch = useCallback(
    async (text: string) => {
      const q = (text || "").trim();
      if (!open || !showResults || !!recipient || q.length < 2) {
        setLoading(false);
        if (q.length === 0) setResults([]);
        return;
      }
      const reqId = ++searchIdRef.current;
      try {
        setLoading(true);
        const res: any = await usersSearch(q);
        if (searchIdRef.current === reqId) {
          setResults((res?.data?.result || res?.result || []) as User[]);
        }
      } catch (e) {
        if (searchIdRef.current === reqId) {
          console.warn("[TransferModal] search failed", e);
        }
      } finally {
        if (searchIdRef.current === reqId) {
          setLoading(false);
        }
      }
    },
    [open, showResults, recipient]
  );
  const debouncedSearch = useDebounceCallback(performSearch, 300);

  useEffect(() => {
    if (!open) return;
    debouncedSearch(query);
  }, [query, open, showResults, recipient]);

  const close = useCallback(() => {
    if (sending) return;
    onOpenChange(false);
    setTimeout(() => {
      setResults([]);
      setRecipient(null);
      setError(null);
      setSending(false);
      setShowResults(false);
      setRecipientFromAddress(false);
    }, 250);
  }, [onOpenChange, sending, setAmount, setQuery]);

  const canSend = useMemo(() => {
    const a = Number(amount || 0);
    const to = recipient?.walletAddress || recipient?.address;
    if (!a || a <= 0) return false;
    if (!to) return false;
    if (!account) return false;
    if (!tokenContract || !tokenAddress) return false;
    if (String(to).toLowerCase() === String(account).toLowerCase())
      return false;
    return true;
  }, [amount, recipient, account, tokenContract, tokenAddress]);

  const handleSend = useCallback(async () => {
    requireAuth(async () => {
      if (sending || !canSend) return;
      if (account?.toLowerCase() === recipient?.walletAddress?.toLowerCase()) {
        setError(t("transfer.toSelf"));
        return;
      }
      setError(null);
      if (!tokenContract || !recipient || !tokenAddress) return;
      try {
        setSending(true);
        const toAddr = (recipient.walletAddress || recipient.address) as string;
        const amountBN = ethers.utils.parseUnits(String(amount), tokenDecimals);
        console.log("[DEBUG] tokenAddress", tokenAddress);
        console.log(
          "[DEBUG] recipient",
          recipient?.walletAddress || recipient?.address
        );

        // Preflight diagnostics to avoid opaque reverts
        try {
          const signerAddr = await tokenContract.signer.getAddress?.();
          // Four independent reads: asked together, so Transfer waits one
          // round trip here instead of four. Any one failing still skips the
          // whole preflight, as it did in sequence.
          const [signerChainId, onchainBal, dec, sym] = await Promise.all([
            tokenContract.signer.getChainId?.(),
            tokenContract.balanceOf(signerAddr),
            tokenContract.decimals?.(),
            tokenContract.symbol?.(),
          ]);
          console.log("[TransferModal] preflight", {
            signerAddr,
            signerChainId,
            tokenAddress,
            tokenDecimals,
            onchainBal: onchainBal?.toString?.(),
            amountBN: amountBN.toString(),
            symbol: sym,
            decimals: dec,
          });
          if (onchainBal && onchainBal.lt(amountBN)) {
            setError(t("transfer.insufficientOnChain"));
            setSending(false);
            return;
          }
        } catch (pfErr) {
          console.warn("[TransferModal] preflight checks failed", pfErr);
        }

        // Use AA-aware write helper which handles web3auth vs local EOA paths
        await erc20TransferAA(tokenContract, toAddr, amountBN, {
          context: "send",
        });
        setAmount.complete(amount, "");
        setQuery.complete(query, "");
        close();
        toastSuccess(t("transfer.sent"));
        try {
          await patchUser(
            (prev) =>
              ({
                tokenBalances: {
                  ...(prev.tokenBalances || {}),
                  DHB: Math.max(
                    0,
                    Number((prev.tokenBalances || {}).DHB || 0) -
                      Number(amount || 0)
                  ),
                },
              } as any)
          );
        } catch {}
      } catch (e: any) {
        console.warn("[TransferModal] transfer failed", e);
        setError(parseTxError(e?.message, "send"));
        // toastError(e, "Transfer failed");
      } finally {
        setSending(false);
      }
    });
  }, [requireAuth,
    t,
    sending,
    canSend,
    tokenContract,
    recipient,
    tokenAddress,
    amount,
    tokenDecimals,
    patchUser,
    close, query, setAmount, setQuery]);

  const renderItem = useCallback(
    ({ item }: { item: User }) => {
      const addr = (item.walletAddress || (item as any).address) as string;
      const selected =
        recipient?.walletAddress === addr || recipient?.address === addr;
      return (
        <TouchableOpacity accessibilityState={{ selected: selected }}
          className={`flex-row items-center p-2 rounded-lg ${
            selected ? "bg-theme-neutrals-800" : "bg-theme-neutrals-900"
          }`}
          onPress={() => {
            setRecipient(item);
            setLoading(false);
            const addr = (item.walletAddress ||
              (item as any).address) as string;
            setQuery(
              item.username ||
                (item as any).displayName ||
                truncateAddress(addr)
            );
            searchIdRef.current++;
            setShowResults(false);
            setRecipientFromAddress(false);
          }}
          activeOpacity={0.85}
        >
          <Avatar uri={getAvatarUrl(item.avatarImageUrl)} size={32} name={item.username || item.displayName} />
          <View className="ml-2 flex-1">
            <Text className="text-white text-sm" numberOfLines={1}>
              {item.username || item.displayName || truncateAddress(addr)}
            </Text>
            <Text
              className="text-theme-neutrals-400 text-[11px]"
              numberOfLines={1}
            >
              {truncateAddress(addr)}
            </Text>
          </View>
          {selected && (
            <Ionicons name="checkmark-circle" size={16} color="#F4F4F5" />
          )}
        </TouchableOpacity>
      );
    },
    [recipient, setQuery]
  );
  // Typed, pasted and scanned text all go through here, so an address from the
  // clipboard or a QR code selects the recipient exactly like a typed one.
  const handleQueryChange = (value: string) => {
    setQuery(value);
    const trimmed = (value || "").trim();
    // If a valid address is pasted/typed, set as recipient and bypass search
    if (ethers.utils?.isAddress?.(trimmed)) {
      setRecipient({
        address: trimmed,
        walletAddress: trimmed,
      } as any);
      setRecipientFromAddress(true);
      setResults([]);
      setLoading(false);
      setShowResults(false);
      searchIdRef.current++;
      return;
    }
    // If editing after setting address, clear recipient
    if (
      recipientFromAddress &&
      !ethers.utils?.isAddress?.(trimmed)
    ) {
      setRecipient(null);
      setRecipientFromAddress(false);
    }
    // Regular search behavior
    if (trimmed.length === 0) {
      setResults([]);
      setLoading(false);
      setShowResults(false);
      searchIdRef.current++;
    } else {
      setShowResults(trimmed.length >= 2);
    }
  };

  return (
    <GlassModal
      visible={open}
      onClose={close}
      presentation="center"
      blurIntensity={40}
    >
      <View className="p-6 gap-5 relative">
        <View className="gap-2">
          <Text className="text-white font-bold text-2xl tracking-wider">
            {t("transfer.title")}
          </Text>
          {!!recipient && (
            <Text className="text-white/70 text-xs">
              {t("transfer.recipient", {
                address: truncateAddress(
                  (recipient.walletAddress ||
                    (recipient as any).address) as string
                ),
              })}
            </Text>
          )}
        </View>
        <View>
          <Text className="text-base text-white mb-2">
            {t("transfer.enterAmount")}{" "}
            <DhbCoin />:
          </Text>
          <TextInput
            keyboardType="numeric"
            placeholder="0"
            placeholderTextColor="#8B8D90"
            value={amount}
            onChangeText={(v) => setAmount(sanitizeAmountInput(v))}
            className="border border-theme-neutrals-700 rounded-lg px-3 h-12 text-white text-base"
          />
          <View className="flex-row justify-between mt-2">
            <Text className="text-[11px] text-white/60">
              {t("transfer.balance", { balance: formatNumber(balance) })} <DhbCoin />
            </Text>
          </View>
          {insufficient && (
            <Text className="text-xs text-white/80 mt-1">
              {t("transfer.insufficient")}
            </Text>
          )}
          {!!recipient &&
            String(
              (recipient.walletAddress || (recipient as any).address) as string
            ).toLowerCase() === String(account).toLowerCase() && (
              <Text className="text-xs text-white/80 mt-1">
                {t("transfer.toSelfHint")}
              </Text>
            )}
          {!!error && (
            <Text className="text-xs text-white/80 mt-1">{error}</Text>
          )}
        </View>
        <View className="relative z-10">
          <View>
            <Text className="text-white text-base font-semibold mb-2">
              {t("transfer.searchUser")}
            </Text>
            <View className="relative">
              <TextInput
                placeholder={t("transfer.searchPlaceholder")}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                placeholderTextColor="#8B8D90"
                value={query}
                onChangeText={handleQueryChange}
                onFocus={() =>
                  setShowResults(
                    !recipientFromAddress && (query || "").trim().length >= 2
                  )
                }
                className="border border-theme-neutrals-700 rounded-lg pr-10 pl-3 h-12 text-white text-base"
              />
              {recipientFromAddress && (
                <TouchableOpacity
                  onPress={() => {
                                  setRecipient(null);
                    setRecipientFromAddress(false);
                    setResults([]);
                    setShowResults(false);
                    setLoading(false);
                    searchIdRef.current++;
                  }}
                  className="absolute right-2 top-2 h-8 w-8 items-center justify-center"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel={t("transfer.clearRecipient")}
                >
                  <Ionicons name="close-circle" size={20} color="#E4E4E7" />
                </TouchableOpacity>
              )}
            </View>
            {!recipientFromAddress && (
              <AddressInputTools scan onValue={handleQueryChange} />
            )}
            {!!recipient && !loading && !showResults && (
              <View className="mt-2">
                <View className="flex-row items-center p-2 rounded-lg bg-theme-neutrals-900">
                  <Avatar
                    uri={getAvatarUrl(recipient.avatarImageUrl)}
                    size={32}
                    name={selectedLabel}
                  />
                  <View className="ml-2 flex-1">
                    <Text className="text-white text-sm" numberOfLines={1}>
                      {recipientFromAddress ? t("transfer.transferringTo") : selectedLabel}
                    </Text>
                    <Text
                      className="text-theme-neutrals-400 text-[11px]"
                      numberOfLines={1}
                    >
                      {truncateAddress(
                        (recipient.walletAddress ||
                          (recipient as any).address) as string
                      )}
                    </Text>
                  </View>
                  <Ionicons name="checkmark-circle" size={16} color="#F4F4F5" />
                </View>
              </View>
            )}
            {loading && !recipient && (
              <PageContentSkeleton section round count={2} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
            )}
            {showResults && (
              <FlatList
                data={results}
                keyExtractor={(item) =>
                  String((item as any).address || item.walletAddress)
                }
                renderItem={renderItem}
                className="max-h-48"
                keyboardShouldPersistTaps="handled"
              />
            )}
          </View>
        </View>
        <View className="flex-row items-center justify-center gap-3">
          <AccentButtonGradient>
            <TouchableOpacity
              disabled={!canSend || sending}
              onPress={handleSend}
              className={`flex-row items-center gap-2 px-5 h-11 rounded-xl bg-transparent ${
                !canSend || sending ? "opacity-60" : ""
              }`}
            >
              {sending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Ionicons name="swap-horizontal" size={18} color="#fff" />
              )}
              <Text className="text-white font-semibold">
                {sending ? t("transfer.transferring") : t("commandCentre.transfer")}
              </Text>
            </TouchableOpacity>
          </AccentButtonGradient>
          <TouchableOpacity
            disabled={sending}
            onPress={close}
            className={`px-5 h-11 rounded-xl bg-theme-neutrals-700 items-center justify-center ${
              sending ? "opacity-60" : ""
            }`}
          >
            <Text className="text-white font-semibold">{t("common.cancel")}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </GlassModal>
  );
};

// Held back until it is first opened. Mounted closed, it still set up the
// token contract (signer checks and an ABI parse) as the wallet page opened.
const TransferModalWhenOpened: React.FC<TransferModalProps> = (props) =>
  useOpenedOnce(props.open) ? <TransferModal {...props} /> : null;

export default TransferModalWhenOpened;
