/**
 * FractionEarningsScreen (Fractions > Portfolio > Fraction earnings)
 * ======================
 * Every share of a post's earnings paid to the people holding its fractions,
 * one row per share. Received = what you got for fractions you hold; Paid out =
 * what your posts' holders got from your earnings. Same page as
 * riftn.com/app/fraction-earnings, from /api/fraction-earnings.
 */
import React, { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PageSection, PageTabs } from "../components/page/PageKit";
import { DeHubLoader } from "../components/DeHubLoader";
import { DeHubRefreshControl } from "../components/Feed/DeHubRefreshControl";
import { FractionPostNumber } from "../components/Fractions/FractionPostNumber";
import { FractionArt } from "../components/Fractions/FractionTile";
import { useAuthState } from "../context/AuthContext";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { formatCount } from "../libs/format-count";
import { appLocale } from "../libs/date.util";
import { tokenLabel } from "../libs/token-label";
import { theme } from "../theme";
import { useAppTheme } from "../context/ThemeContext";
import { ScreenNames } from "../navigation/ScreenNames";
import {
  getFractionEarnings,
  type FractionEarning,
  type FractionEarningsRole,
} from "../services/fraction-earnings.service";

/** Money keeps exact numbers: grouped, never shortened. */
export function exactTokens(amount: string): string {
  const [whole, frac] = String(amount || "0").split(".");
  let grouped = whole;
  let point = ".";
  try {
    const locale = appLocale() || "en";
    grouped = Number(whole).toLocaleString(locale, { maximumFractionDigits: 0 });
    point = (0.1).toLocaleString(locale).charAt(1) || ".";
  } catch {
    /* keep it as sent */
  }
  return frac ? `${grouped}${point}${frac}` : grouped;
}

/** Written out, not built from a template, so the language packs carry them. */
function sourceLabel(t: TFunction, source: string): string {
  if (source === "ppv") return t("fractionEarnings.sourcePpv", { defaultValue: "Pay-per-view" });
  if (source === "ad") return t("fractionEarnings.sourceAd", { defaultValue: "Ad" });
  return t("fractionEarnings.sourceTip", { defaultValue: "Tip" });
}

function personName(p: FractionEarning["counterparty"]): string {
  if (p.username) return `@${p.username}`;
  if (p.displayName) return p.displayName;
  return p.address ? `${p.address.slice(0, 6)}…${p.address.slice(-4)}` : "";
}

function shortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(appLocale() || "en", { day: "numeric", month: "short" });
  } catch {
    return iso.slice(0, 10);
  }
}

function EarningRow({ item, role, onOpen }: { item: FractionEarning; role: FractionEarningsRole; onOpen: () => void }) {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  // Light themes need the deep shades to stay readable on white.
  const statusColor = item.paid ? (isLight ? "hsla(163, 94%, 24%, 1)" : "#34D399") : (isLight ? "hsla(23, 83%, 31%, 1)" : "#FBBF24");
  const title = item.post?.deleted
    ? t("fractionEarnings.removedPost", { defaultValue: "Removed post" })
    : item.post?.name?.trim() || t("fractions.postNumber", { id: item.tokenId });
  const vars = { fractions: formatCount(item.fractions), supply: formatCount(item.supply), name: personName(item.counterparty) };
  const who = role === "holder"
    ? t("fractionEarnings.fromWho", { ...vars, defaultValue: "{{fractions}} of {{supply}} · from {{name}}" })
    : t("fractionEarnings.toWho", { ...vars, defaultValue: "{{fractions}} of {{supply}} · to {{name}}" });
  return (
    <Pressable onPress={onOpen} style={({ pressed }) => [styles.row, pressed && styles.pressed]} accessibilityRole="button">
      <View style={styles.thumb}>
        <FractionArt compact tokenId={String(item.tokenId)} title={item.post?.name} postType={item.post?.postType} />
      </View>
      <View style={styles.rowMain}>
        <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
        {!item.post?.deleted && <FractionPostNumber title={item.post?.name} tokenId={item.tokenId} />}
        <Text style={styles.rowMeta} numberOfLines={1}>{sourceLabel(t, item.source)} · {who}</Text>
      </View>
      <View style={styles.rowSide}>
        <Text style={styles.amount} numberOfLines={1}>
          {exactTokens(item.amount)} <Text style={styles.unit}>{tokenLabel()}</Text>
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          <Text style={{ color: statusColor, fontWeight: "600" }}>
            {item.paid
              ? t("fractionEarnings.statusPaid", { defaultValue: "Paid" })
              : t("fractionEarnings.statusOwed", { defaultValue: "Owed" })}
          </Text>
          {" · "}{shortDate(item.createdAt)}
        </Text>
      </View>
    </Pressable>
  );
}

function Total({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <View style={styles.total}>
      <Text style={styles.totalLabel} numberOfLines={1}>{label}</Text>
      <Text style={styles.totalValue} numberOfLines={1}>{value}</Text>
      {unit ? <Text style={styles.totalLabel} numberOfLines={1}>{unit}</Text> : null}
    </View>
  );
}

export default function FractionEarningsScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { isSignedIn } = useAuthState();
  const openSignIn = useOpenSignIn();
  const [role, setRole] = useState<FractionEarningsRole>("holder");

  const query = useInfiniteQuery({
    queryKey: ["fraction-earnings", role],
    queryFn: ({ pageParam }) => getFractionEarnings(role, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextBefore,
    enabled: !!isSignedIn,
    staleTime: 30_000,
  });
  const first = query.data?.pages[0];
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const unit = tokenLabel();
  const openGuide = () => navigation.navigate(ScreenNames.Guide, { section: "fraction-ownership" });

  const tabs = (
    <PageTabs
      value={role}
      onChange={setRole}
      tabs={[
        { id: "holder", label: t("fractionEarnings.tabReceived", { defaultValue: "Received" }) },
        { id: "creator", label: t("fractionEarnings.tabPaidOut", { defaultValue: "Paid out" }) },
      ]}
      style={{ marginBottom: 4 }}
    />
  );

  let body: React.ReactNode;
  if (!isSignedIn) {
    body = (
      <PageEmpty
        icon="fractions"
        title={t("fractionEarnings.signIn", { defaultValue: "Sign in to see your fraction earnings" })}
        action={<KitButton label={t("fractionEarnings.signInAction", { defaultValue: "Sign in" })} onPress={() => openSignIn()} />}
      />
    );
  } else if (query.isLoading) {
    body = <>{tabs}<View style={styles.center}><DeHubLoader size={56} /></View></>;
  } else if (query.isError || !first) {
    body = (
      <>
        {tabs}
        <PageEmpty
          icon="fractions"
          title={t("fractionEarnings.loadFailed", { defaultValue: "Couldn't load your fraction earnings" })}
          action={<KitButton label={t("common.retry", { defaultValue: "Retry" })} onPress={() => query.refetch()} />}
        />
      </>
    );
  } else {
    const header = (
      <>
        {tabs}
        <PageSection>
          <View style={styles.totals}>
            <Total
              label={role === "holder"
                ? t("fractionEarnings.totalReceived", { defaultValue: "Paid to you" })
                : t("fractionEarnings.totalPaidOut", { defaultValue: "Paid to holders" })}
              value={exactTokens(first.totals.paid)}
              unit={unit}
            />
            <Total label={t("fractionEarnings.totalOwed", { defaultValue: "Owed" })} value={exactTokens(first.totals.owed)} unit={unit} />
            <Total label={t("fractionEarnings.totalShares", { defaultValue: "Shares" })} value={formatCount(first.totals.shares)} />
          </View>
          {first.totals.owed !== "0" ? (
            <Text style={styles.note}>
              {t("fractionEarnings.owedNote", { defaultValue: "Owed shares are paid as soon as the creator has the tokens. We retry every 5 minutes." })}
            </Text>
          ) : null}
        </PageSection>
        {items.length > 0 ? (
          <PageSection
            title={t("fractionEarnings.listTitle", { defaultValue: "Every share" })}
            action={
              <Pressable onPress={openGuide} hitSlop={10} accessibilityRole="link">
                <Text style={styles.link}>{t("fractionEarnings.howItWorks", { defaultValue: "How fractions work" })}</Text>
              </Pressable>
            }
          />
        ) : null}
      </>
    );
    body = (
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.rowWrap}>
            <EarningRow item={item} role={role} onOpen={() => navigation.navigate(ScreenNames.FeedDetail, { postId: String(item.tokenId) })} />
          </View>
        )}
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <PageEmpty
            icon="fractions"
            title={role === "holder"
              ? t("fractionEarnings.emptyHolderTitle", { defaultValue: "No fraction earnings yet" })
              : t("fractionEarnings.emptyCreatorTitle", { defaultValue: "Nothing paid out yet" })}
            body={role === "holder"
              ? t("fractionEarnings.emptyHolderBody", { defaultValue: "When a post you hold fractions of earns a tip, your share shows up here." })
              : t("fractionEarnings.emptyCreatorBody", { defaultValue: "When people hold fractions of your post, their share of its tips shows up here." })}
            action={<KitButton variant="quiet" label={t("fractionEarnings.howItWorks", { defaultValue: "How fractions work" })} onPress={openGuide} />}
          />
        }
        ListFooterComponent={
          query.hasNextPage ? (
            <View style={styles.more}>
              <KitButton
                variant="quiet"
                label={t("fractionEarnings.loadMore", { defaultValue: "Load more" })}
                onPress={() => query.fetchNextPage()}
                disabled={query.isFetchingNextPage}
              />
            </View>
          ) : null
        }
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, paddingTop: 4 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<DeHubRefreshControl refreshing={query.isRefetching} onRefresh={() => query.refetch()} tintColor={theme.colors.accent} />}
      />
    );
  }

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={t("fractionEarnings.title", { defaultValue: "Fraction earnings" })}
        subtitle={t("fractionEarnings.subtitle", { defaultValue: "Shares of post earnings" })}
        icon="fractions"
      />
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  center: { alignItems: "center", justifyContent: "center", paddingVertical: 64 },
  totals: { flexDirection: "row", gap: 12 },
  total: { flex: 1, minWidth: 0, gap: 2 },
  totalLabel: { color: "#A1A1AA", fontSize: 12, fontWeight: "600" },
  totalValue: { color: "#FFFFFF", fontSize: 18, fontWeight: "700", lineHeight: 24 },
  note: { color: "#A1A1AA", fontSize: 12, lineHeight: 18, marginTop: 8 },
  link: { color: "#D4D4D8", fontSize: 13, fontWeight: "600" },
  rowWrap: { paddingHorizontal: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 8 },
  pressed: { opacity: 0.85 },
  thumb: { width: 44, height: 44, borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.05)" },
  rowMain: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", lineHeight: 20 },
  rowMeta: { color: "#A1A1AA", fontSize: 12, lineHeight: 18 },
  rowSide: { alignItems: "flex-end", gap: 2, flexShrink: 0, maxWidth: "40%" },
  amount: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", lineHeight: 20 },
  unit: { color: "#A1A1AA", fontSize: 12, fontWeight: "500" },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.10)", marginHorizontal: 16 },
  more: { alignItems: "center", paddingTop: 12 },
});
