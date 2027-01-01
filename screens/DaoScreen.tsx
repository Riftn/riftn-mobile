import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import SkeletonBlock from "../components/Feed/SkeletonBlock";
import LoadErrorState from "../components/ui/LoadErrorState";
/**
 * DAO Screen
 * ==========
 * Native twin of web's /dao. The treasury's balance, who has funded it and the share of the pool each contributor holds — the weight
 * their vote carries when the DAO decides how the treasury is spent.
 */

import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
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
import Icon from "../components/ui/Icon";
import GlassModal from "../components/ui/GlassModal";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageSection, usePageTop } from "../components/page/PageKit";
import Avatar from "../components/common/Avatar";
import { theme } from "../theme";
import { getAvatarUrl } from "../libs/misc";
import { toastError, toastSuccess } from "../libs/toast";
import { getAccount } from "../services/user.service";
import { useUser, useAuthState, useAuthActions } from "../context/AuthContext";
import { useMaybeUserProfileSheet } from "../context/UserProfileSheetContext";
import { holdPerson } from "../libs/item-menu";
import { useDaoTreasury, useContributeToDao } from "../hooks/useDaoTreasury";
import { useAppTokens, useAppTokensConfig } from "../hooks/useAppTokens";
import { openBuyTokens, toastTokensShort } from "../libs/riftn-pay";
import { ButtonLoader } from "../components/DeHubLoader";
import { shortDay } from "../libs/date.util";
import { DhbCoin } from "../components/common/DhbCoin";
import DaoProposals from "../components/Dao/DaoProposals";
import {
  IN_APP_CHAIN_ID,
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
  const sheet = useMaybeUserProfileSheet();
  const open = () => sheet?.showUserProfile(row.address);
  return (
    <Pressable
      onPress={open}
      onLongPress={() => holdPerson({ address: row.address }, open)}
      delayLongPress={450}
      accessibilityRole="button"
      style={styles.row}
    >
      <Text style={styles.rank}>{rank}</Text>
      <Avatar uri={profile.avatar} size={32} name={profile.name} />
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
    </Pressable>
  );
};

const RecentRow: React.FC<{ item: DaoContribution }> = ({ item }) => {
  const profile = useContributorProfile(item.from);
  const when = item.timestamp ? shortDay(item.timestamp * 1000) : "";
  const cells = (
    <>
      <Text style={styles.recentName} numberOfLines={1}>{profile.name}</Text>
      <Text style={styles.recentWhen}>{when}</Text>
      <Text style={styles.recentAmount}>+{formatDhb(item.amount)}</Text>
    </>
  );
  // Only the ones made on chain have a transaction page to open.
  if (item.chainId === IN_APP_CHAIN_ID) return <View style={[styles.recentRow, styles.recentPlain]}>{cells}</View>;
  return (
    <Pressable onPress={() => Linking.openURL(daoTxUrl(item.chainId, item.txHash))} style={styles.recentRow}>
      {cells}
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
  const { mutateAsync: contribute, isPending } = useContributeToDao();
  const { data: config } = useAppTokensConfig(sheetOpen);
  const { data: tokens } = useAppTokens(sheetOpen && signedIn);

  const self = (user?.walletAddress || user?.address || "").toLowerCase() || null;
  const ownRow = useMemo(
    () => (self && data ? data.contributors.find((c) => c.address === self) ?? null : null),
    [data, self],
  );

  const openContribute = useCallback(() => {
    requireAuth(() => setSheetOpen(true));
  }, [requireAuth]);

  const parsed = Math.floor(Number(amount));
  const valid = Number.isFinite(parsed) && parsed > 0;

  const held = tokens ? Math.floor(Number(tokens.balance)) : null;
  const short = valid && held !== null && parsed > held;
  const ready = config?.dao === true;

  // A latch, not the button's disabled state: the second tap of a double tap
  // runs this from a closure that still reads false.
  const sendingRef = useRef(false);

  const handleSend = useCallback(async () => {
    if (short) {
      setSheetOpen(false);
      openBuyTokens();
      return;
    }
    if (!valid || !ready || sendingRef.current) return;
    sendingRef.current = true;
    try {
      await contribute(parsed);
      toastSuccess(t("dao.yourContribution", { amount: parsed.toLocaleString() }));
      setAmount.complete(amount, "");
      setSheetOpen(false);
    } catch (err) {
      if (!toastTokensShort(err)) toastError(err, t("dao.sendFailed"));
    } finally {
      sendingRef.current = false;
    }
  }, [short, valid, ready, parsed, contribute, t, setAmount, amount]);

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
            <Pressable accessibilityRole="button" accessibilityLabel={t("common.refresh")} onPress={() => refetch()} hitSlop={8} style={styles.iconBtn}>
              <Icon name="RefreshCw" size={16} color="#A1A1AA" />
            </Pressable>
          </View>
          {isError && !data ? <LoadErrorState compact onRetry={refetch} /> : null}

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
    </>
  );

  const contributors = data?.contributors ?? [];

  const footer = data && data.recent.length > 0 ? (
    <PageSection rows title={t("dao.recent")}>
      <View>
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
        <PageSection title={t("dao.howItWorksTitle")}>
          <View style={{ gap: 8 }}>
            <Text style={styles.body}>{t("dao.howItWorksBody")}</Text>
            <Text style={styles.body}>{t("copy.37bd766fa812", { defaultValue: "Anyone can propose. Contributors accept or reject with their recorded contribution weight." })}</Text>
            <Text style={styles.body}>{t("dao.votingPowerNote")}</Text>
          </View>
        </PageSection>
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
              <PageContentSkeleton section round style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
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
              {held !== null && (
                <Pressable onPress={() => setAmount(String(held))} hitSlop={8} style={{ marginLeft: "auto" }}>
                  <Text style={styles.hint}>{t("dao.youHold", { amount: formatDhb(held) })}</Text>
                </Pressable>
              )}
            </View>

            <Text style={styles.hint}>{config && !ready ? t("stores.tokensSoon") : t("dao.irreversible")}</Text>

            <KitButton
              label={short ? t("badgeShowcase.buyTokens") : valid ? t("dao.sendAmount", { amount: parsed.toLocaleString() }) : t("dao.contribute")}
              onPress={handleSend}
              disabled={isPending || !valid || (!short && !ready)}
              icon={isPending ? <ButtonLoader /> : undefined}
              style={{ marginTop: 12 }}
            />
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
  hint: { color: "#71717A", fontSize: 12, lineHeight: 17 },
  body: { color: "#A1A1AA", fontSize: 13, lineHeight: 19 },
  power: { color: "#FFFFFF", fontSize: 26, fontWeight: "800", fontVariant: ["tabular-nums"] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.1)",
    paddingVertical: 10,
  },
  rank: { width: 18, color: "#71717A", fontSize: 12, fontWeight: "600" },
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
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.1)",
    paddingVertical: 10,
  },
  // Keeps the columns in line with the rows that end in a link icon.
  recentPlain: { paddingRight: 23 },
  // Fixed date and amount columns so every row lines up whatever the name length.
  recentName: { flex: 1, minWidth: 0, color: "#D4D4D8", fontSize: 13 },
  recentWhen: { width: 76, textAlign: "right", color: "#71717A", fontSize: 11, fontVariant: ["tabular-nums"] },
  recentAmount: { width: 84, textAlign: "right", color: "#FFFFFF", fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  sheet: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, gap: 8 },
  sheetTitle: { color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  input: {
    color: "#FFFFFF",
    fontSize: 16,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  quickRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  quickChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.06)" },
  quickText: { color: "#D4D4D8", fontSize: 12 },
});
