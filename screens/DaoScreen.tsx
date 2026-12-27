import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import SkeletonBlock from "../components/Feed/SkeletonBlock";
import LoadErrorState from "../components/ui/LoadErrorState";
/**
 * DAO Screen
 * ==========
 * Native twin of web's /dao. The treasury wallet, its live balance, who has
 * funded it and the share of the pool each contributor holds — the weight
 * their vote carries when the DAO decides how the treasury is spent.
 */

import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
  TextInput,
  Linking,
  KeyboardAvoidingView,
  Platform,
} from "react-native";

import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useRoute } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import Icon from "../components/ui/Icon";
import GlassModal from "../components/ui/GlassModal";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageSection, usePageTop } from "../components/page/PageKit";
import PersonAvatar from "../components/common/PersonAvatar";
import { theme } from "../theme";
import { getAvatarUrl } from "../libs/misc";
import { toastError, toastSuccess } from "../libs/toast";
import { getAccount } from "../services/user.service";
import { useUser, useAuthState, useAuthActions } from "../context/AuthContext";
import { useDaoTreasury, useContributeToDao } from "../hooks/useDaoTreasury";
import { appLocale } from "../libs/date.util";
import { DhbCoin } from "../components/common/DhbCoin";
import DaoProposals from "../components/Dao/DaoProposals";
import {
  DAO_TREASURY_ADDRESS,
  daoTxUrl,
  formatDhb,
  formatShare,
  type DaoContributor,
  type DaoContribution,
} from "../libs/dao-treasury";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import WebPurchaseLink from "../components/common/WebPurchaseLink";
import { DIGITAL_PURCHASES_ENABLED } from "../config/storefront";
import { personName, personHandle } from "../libs/person-name";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

const QUICK_AMOUNTS = [100, 1_000, 10_000];

function useContributorProfile(address: string) {
  const { data } = useQuery({
    queryKey: ["dao-contributor-profile", address],
    queryFn: async () => {
      try {
        const res = await getAccount(address);
        // The API is deployed in both envelope shapes. Only accepting the
        // older `data.result` response made live contributor rows fall back
        // to wallet addresses and initials while web showed their profiles.
        return (res as any)?.data?.result ?? (res as any)?.result ?? null;
      } catch {
        return null;
      }
    },
    staleTime: 10 * 60_000,
  });
  const username: string | undefined = data?.username || undefined;
  return {
    avatar: getAvatarUrl(data?.avatarImageUrl, 32),
    name: personName({ displayName: data?.displayName, username }),
    handle: personHandle({ username }),
  };
}

const ContributorRow: React.FC<{ row: DaoContributor; rank: number; isSelf: boolean }> = ({ row, rank, isSelf }) => {
  const { t } = useTranslation();
  const profile = useContributorProfile(row.address);
  return (
    <View style={[styles.row, isSelf && styles.rowSelf]}>
      <Text style={styles.rank}>{rank}</Text>
      <PersonAvatar person={{ address: row.address }} uri={profile.avatar} size={32} name={profile.name} />
      <View style={styles.rowBody}>
        <View style={styles.rowTitle}>
          <Text style={styles.rowName} numberOfLines={1}>{profile.name}</Text>
          {isSelf && <Text style={styles.youTag}>{t("dao.you")}</Text>}
        </View>
        <Text style={styles.rowMeta} numberOfLines={1}>
          {[profile.handle, t("dao.transferCount", { count: row.txCount })].filter(Boolean).join(" · ")}
        </Text>
        <View style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${Math.max(1, row.share * 100)}%` }]} />
        </View>
      </View>
      <View style={styles.rowRight}>
        <Text style={styles.rowAmount}>{formatDhb(row.amount)} <DhbCoin /></Text>
        <Text style={styles.rowShare}>{formatShare(row.share)} {t("dao.power")}</Text>
      </View>
    </View>
  );
};

const RecentRow: React.FC<{ item: DaoContribution }> = ({ item }) => {
  const profile = useContributorProfile(item.from);
  const when = item.timestamp ? new Date(item.timestamp * 1000).toLocaleDateString(appLocale()) : "";
  return (
    <Pressable onPress={() => Linking.openURL(daoTxUrl(item.chainId, item.txHash))} style={styles.recentRow}>
      <Text style={styles.recentName} numberOfLines={1}>{profile.name}</Text>
      <Text style={styles.recentWhen}>{when}</Text>
      <Text style={styles.recentAmount}>+{formatDhb(item.amount)}</Text>
      <Icon name="ExternalLink" size={13} color="#71717A" />
    </Pressable>
  );
};

export default function DaoScreen() {
  const insets = useSafeAreaInsets();
  const pageTop = usePageTop();
  // A DAO notification names its proposal: that card leads the list and the
  // page scrolls down to it, instead of opening at the treasury header.
  const route = useRoute<any>();
  const focusedProposalId: string | undefined = typeof route.params?.proposalId === "string" ? route.params.proposalId : undefined;
  const scrollRef = useRef<ScrollView>(null);
  const scrolledForRef = useRef<string | null>(null);
  const onProposalsLayout = useCallback((y: number) => {
    if (!focusedProposalId || scrolledForRef.current === focusedProposalId) return;
    scrolledForRef.current = focusedProposalId;
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true }));
  }, [focusedProposalId]);
  const { t } = useTranslation();
  const user = useUser();
  const { isSignedIn, needsUsername } = useAuthState();
  const { requireAuth } = useAuthActions();
  const signedIn = isSignedIn && !needsUsername;

  const { data, isLoading, isError, refetch, isRefetching } = useDaoTreasury();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [amount, setAmount] = useSurfaceDraft("screens/DaoScreen.tsx:amount", "");
  const pay = useContributeToDao(sheetOpen && signedIn);

  const self = (user?.walletAddress || user?.address || "").toLowerCase() || null;
  const ownRow = useMemo(
    () => (self && data ? data.contributors.find((c) => c.address === self) ?? null : null),
    [data, self],
  );

  const openContribute = useCallback(() => {
    requireAuth(() => setSheetOpen(true));
  }, [requireAuth]);

  const copyAddress = useCallback(async () => {
    await Clipboard.setStringAsync(DAO_TREASURY_ADDRESS);
    toastSuccess(t("dao.addressCopied"));
  }, [t]);

  const parsed = Math.floor(Number(amount));
  const valid = Number.isFinite(parsed) && parsed > 0;

  // A synchronous latch, not the button's disabled state: `pay.isPending` is
  // React state, so the second tap of a double tap runs this callback from a
  // closure that still reads false and sends a second transfer. Same fix as
  // the live-gift sheet.
  const sendingRef = useRef(false);

  const handleSend = useCallback(async () => {
    if (!valid || sendingRef.current) return;
    sendingRef.current = true;
    try {
      const result = await pay.contribute(parsed);
      toastSuccess(
        t("dao.sentDesc", { amount: parsed.toLocaleString(), chain: pay.chainName || "" }),
      );
      setAmount.complete(amount, "");
      setSheetOpen(false);
      // The transfer is out; only a revert is still worth saying, and it
      // arrives long after the sheet has gone.
      result.confirmed.then((ok) => {
        if (!ok) toastError(null, t("dao.sendFailed"));
      });
    } catch (err) {
      toastError(err, t("dao.sendFailed"));
    } finally {
      sendingRef.current = false;
    }
  }, [valid, parsed, pay, t, setAmount, amount]);

  const header = (
    <>
      <PageSection>
        <View style={styles.cardBody}>
          <View style={styles.balanceRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{t("dao.treasuryBalance")}</Text>
              {isLoading ? (
                <SkeletonBlock style={styles.balanceBones} />
              ) : isError && !data ? null : (
                <Text style={styles.balance}>{formatDhb(data?.totalBalance ?? 0)} <DhbCoin size={24} /></Text>
              )}
            </View>
            <Pressable onPress={() => refetch()} hitSlop={8} style={styles.iconBtn}>
              <Icon name="RefreshCw" size={16} color="#A1A1AA" />
            </Pressable>
          </View>
          {isError && !data ? <LoadErrorState compact onRetry={refetch} /> : null}

          {data && (
            <View style={styles.chainGrid}>
              {data.balances.map((b) => (
                <Pressable
                  key={b.chainId}
                  onPress={() => Linking.openURL(`${b.explorerUrl}/address/${DAO_TREASURY_ADDRESS}`)}
                  style={styles.chainCell}
                >
                  <Text style={styles.chainName}>{b.name}</Text>
                  <Text style={styles.chainAmount}>{formatDhb(b.amount)}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {DIGITAL_PURCHASES_ENABLED && (
            <>
              <Text style={[styles.label, { marginTop: 14 }]}>{t("dao.treasuryAddress")}</Text>
              <View style={styles.addressRow}>
                <Text style={styles.address} numberOfLines={1} ellipsizeMode="middle">{DAO_TREASURY_ADDRESS}</Text>
                <Pressable onPress={copyAddress} hitSlop={8} style={styles.copyBtn}>
                  <Icon name="Copy" size={15} color="#FAFAFA" />
                </Pressable>
              </View>
              <Text style={styles.hint}>{t("dao.sendAnyWallet")}</Text>
            </>
          )}

          {/* iOS reads the DAO here; contributing stays on riftn.com (US link-out only). */}
          {DIGITAL_PURCHASES_ENABLED ? (
            <KitButton label={t("dao.contribute")} onPress={openContribute} style={{ marginTop: 12 }} />
          ) : (
            <WebPurchaseLink path="/dao" style={{ marginTop: 12 }} />
          )}
        </View>
      </PageSection>

      {signedIn && data && (ownRow || !data.partial) && (
        <PageSection>
          <View style={styles.cardBody}>
            <Text style={styles.label}>{t("dao.yourPower")}</Text>
            {ownRow ? (
              <>
                <Text style={styles.power}>{formatShare(ownRow.share)}</Text>
                <Text style={styles.hint}>{t("dao.yourContribution", { amount: formatDhb(ownRow.amount) })}</Text>
              </>
            ) : (
              <Text style={styles.hint}>{t("dao.noContributionYet")}</Text>
            )}
          </View>
        </PageSection>
      )}

      <PageSection title={t("dao.howItWorksTitle")}>
        <Text style={styles.body}>{t("dao.howItWorksBody")}</Text>
      </PageSection>
    </>
  );

  const contributors = data?.contributors ?? [];

  const footer = data && data.recent.length > 0 ? (
    <PageSection rows title={t("dao.recent")}>
      <View style={{ gap: 6 }}>
        {data.recent.map((item) => <RecentRow key={`${item.chainId}-${item.txHash}`} item={item} />)}
      </View>
    </PageSection>
  ) : null;

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={t("dao.title")}
        icon="dao"
      />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingTop: pageTop, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
        showsVerticalScrollIndicator={false}
        refreshControl={<DeHubRefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={theme.colors.accent} />}
      >
        {header}
        <View onLayout={(e) => onProposalsLayout(e.nativeEvent.layout.y)}>
          <DaoProposals focusedId={focusedProposalId} />
        </View>
        <PageSection
          rows={contributors.length > 0}
          title={t("dao.contributors")}
          action={data && !data.partial ? <Text style={styles.hint}>{t("dao.pooledTotal", { amount: formatDhb(data.totalContributed) })}</Text> : undefined}
        >
          <View style={{ gap: 8 }}>
            {contributors.length > 0 ? (
              contributors.map((item, index) => (
                <ContributorRow key={item.address} row={item} rank={index + 1} isSelf={item.address === self} />
              ))
            ) : isLoading ? (
              <View style={styles.center}><PageContentSkeleton /></View>
            ) : !data || data.partial ? (
              <LoadErrorState compact onRetry={refetch} />
            ) : (
              <Text style={styles.hint}>{t("dao.noContributors")}</Text>
            )}
          </View>
        </PageSection>
        {footer}
      </ScrollView>

      <GlassModal scrollable visible={DIGITAL_PURCHASES_ENABLED && sheetOpen} onClose={() => setSheetOpen(false)} presentation="bottom" maxHeight="80%">
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{t("dao.contribute")}</Text>
            <Text style={styles.body}>{t("dao.contributeIntro")}</Text>

            <Text style={[styles.label, { marginTop: 8 }]}>{t("dao.amountLabel")}</Text>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              keyboardType="number-pad"
              placeholder="1000"
              placeholderTextColor="#52525B"
              style={styles.input}
            />
            <View style={styles.quickRow}>
              {QUICK_AMOUNTS.map((q) => (
                <Pressable key={q} onPress={() => setAmount(String(q))} style={styles.quickChip}>
                  <Text style={styles.quickText}>{q.toLocaleString()}</Text>
                </Pressable>
              ))}
              {pay.walletDhb > 0 && (
                <Pressable onPress={() => setAmount(String(Math.floor(pay.walletDhb)))} style={{ marginLeft: "auto" }}>
                  <Text style={styles.hint}>{t("dao.youHold", { amount: formatDhb(pay.walletDhb) })}</Text>
                </Pressable>
              )}
            </View>

            {pay.unsupportedChain && (
              <Text style={styles.error}>{t("dao.switchChain", { chains: pay.unsupportedChain })}</Text>
            )}
            <Text style={styles.hint}>{t("dao.irreversible")}</Text>

            <Pressable
              onPress={handleSend}
              disabled={!valid || pay.isPending || !!pay.unsupportedChain}
              style={[styles.primaryBtn, (!valid || pay.isPending || !!pay.unsupportedChain) && { opacity: 0.5 }]}
            >
              {pay.isPending ? (
                <ActivityIndicator color="#09090B" />
              ) : (
                <>
                  <Icon name="HeartHandshake" size={16} color="#09090B" />
                  <Text style={styles.primaryBtnText}>
                    {valid ? t("dao.sendAmount", { amount: parsed.toLocaleString() }) : t("dao.contribute")}
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </GlassModal>
      <DeHubRefreshMark refreshing={isRefetching} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  cardBody: { gap: 6 },
  balanceRow: { flexDirection: "row", alignItems: "flex-start" },
  label: { color: "#71717A", fontSize: 12 },
  balanceBones: { width: 150, height: 30, borderRadius: 8, marginTop: 6 },
  balance: { color: "#FFFFFF", fontSize: 30, fontWeight: "800", marginTop: 2, fontVariant: ["tabular-nums"] },
  iconBtn: { padding: 6 },
  chainGrid: { flexDirection: "row", gap: 8, marginTop: 10 },
  chainCell: {
    flex: 1,
    paddingVertical: 4,
  },
  chainName: { color: "#71717A", fontSize: 11 },
  chainAmount: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
  addressRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  address: {
    flex: 1,
    color: "#D4D4D8",
    fontSize: 12,
    minWidth: 0,
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  copyBtn: { padding: 9 },
  hint: { color: "#71717A", fontSize: 12, lineHeight: 17 },
  error: { color: "#F87171", fontSize: 12, marginTop: 4 },
  body: { color: "#A1A1AA", fontSize: 13, lineHeight: 19 },
  primaryBtn: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    paddingVertical: 11,
  },
  primaryBtnText: { color: "#09090B", fontSize: 14, fontWeight: "700" },
  power: { color: "#FFFFFF", fontSize: 26, fontWeight: "800", fontVariant: ["tabular-nums"] },
  sectionTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 2, paddingTop: 6 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.1)",
    paddingVertical: 10,
  },
  rowSelf: { marginHorizontal: -8, paddingHorizontal: 8, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.10)" },
  rank: { width: 18, textAlign: "center", color: "#71717A", fontSize: 12, fontWeight: "600" },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { flexDirection: "row", alignItems: "center", gap: 6 },
  rowName: { color: "#FFFFFF", fontSize: 13, fontWeight: "600", flexShrink: 1 },
  youTag: { color: "#A1A1AA", fontSize: 12 },
  rowMeta: { color: "#71717A", fontSize: 11 },
  barTrack: { height: 4, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.10)", overflow: "hidden", marginTop: 4 },
  barFill: { height: "100%", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.7)" },
  rowRight: { alignItems: "flex-end" },
  rowAmount: { color: "#FFFFFF", fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  rowShare: { color: "#A1A1AA", fontSize: 11, fontVariant: ["tabular-nums"] },
  recentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.03)",
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  // Fixed date and amount columns so every row lines up whatever the name length.
  recentName: { flex: 1, minWidth: 0, color: "#D4D4D8", fontSize: 13 },
  recentWhen: { width: 76, textAlign: "right", color: "#71717A", fontSize: 11, fontVariant: ["tabular-nums"] },
  recentAmount: { width: 84, textAlign: "right", color: "#FFFFFF", fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  center: { alignItems: "center", justifyContent: "center", paddingVertical: 32 },
  sheet: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, gap: 8 },
  sheetTitle: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  input: {
    color: "#FFFFFF",
    fontSize: 16,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  quickRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  quickChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.06)" },
  quickText: { color: "#D4D4D8", fontSize: 12 },
});
