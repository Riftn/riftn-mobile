/**
 * Every line behind a Money source, in the app. Opened from Stats > Money
 * ("Where the money comes from"): the same list riftn.com/stats shows as its
 * revenue (or token-tax) ledger, read from the same public endpoint, so a tap
 * stays in the app instead of jumping to the website.
 *
 * On-chain lines link to their transaction on BscScan/BaseScan in an in-app
 * browser; off-chain lines (card payments, plan invoices) say so.
 */
import { namedSources } from "./sourceNames";
import React, { useEffect, useMemo, useState } from "react";
import LoadErrorState from "../ui/LoadErrorState";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import * as WebBrowser from "expo-web-browser";
import DraggableSheet, { SheetScrollView } from "../ui/DraggableSheet";
import Icon from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import { formatCount } from "../../libs/format-count";
import { tokenLabel } from "../../libs/token-label";
import SheetModal from "../ui/SheetModal";
import { DrawerSurface } from "../ui/SheetGlass";

type Chain = "bsc" | "base";

interface LedgerItem {
  date: string;
  source: string;
  usd: number;
  amount?: number;
  unit?: string;
  count?: number;
  ref?: { chain: Chain; tx?: string; address?: string };
  note?: string;
  counted?: boolean;
  priced?: boolean;
}

interface FinanceLedger {
  ok: true;
  sources: { id: string; label: string; status: "ok" | "partial" | "unavailable" }[];
  explorers: Record<Chain, string>;
  addresses: { label: string; address: string; chains: Chain[] }[];
  notes?: string[];
  items: LedgerItem[];
}

const ENDPOINT = "https://riftn.com/api/finance-stats";
const PAGE = 25;

function formatUsd(n: number): string {
  const abs = Math.abs(n);
  const digits = abs < 10_000 ? 2 : 0;
  const body = `$${abs.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
  return n < 0 ? `−${body}` : body;
}

function formatAmount(item: LedgerItem): string | null {
  if (item.amount == null || !item.unit || item.unit === "USD") return null;
  const digits = item.unit === "BNB" ? 4 : item.unit === "DHB" ? 0 : 2;
  return `${item.amount.toLocaleString("en-US", { maximumFractionDigits: digits })} ${tokenLabel(item.unit)}`;
}

const shortHash = (value: string) => `${value.slice(0, 6)}…${value.slice(-4)}`;

/** First UTC day inside the page's range, or null for all time. */
function rangeStart(days: number | null): string | null {
  if (days == null) return null;
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return start.toISOString().slice(0, 10);
}

function proofUrl(ledger: FinanceLedger, item: LedgerItem): string | null {
  const ref = item.ref;
  if (!ref) return null;
  if (ref.tx) return `${ledger.explorers[ref.chain]}/tx/${ref.tx}`;
  if (ref.address) return `${ledger.explorers[ref.chain]}/address/${ref.address}#events`;
  return null;
}

const openProof = (url: string) => { void WebBrowser.openBrowserAsync(url).catch(() => {}); };

export interface FinanceLedgerTarget {
  source: string;
  tax: boolean;
}

export default function FinanceLedgerSheet({
  target,
  days,
  onClose,
}: {
  /** What was tapped, or null when the sheet is shut. */
  target: FinanceLedgerTarget | null;
  /** The Stats page's range in days; null is all time. The token-tax ledger is fixed history. */
  days: number | null;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const tax = !!target?.tax;
  const language = i18n.language?.split(/[-_]/)[0].toLowerCase() === "tr" ? "tr" : "en";
  const [source, setSource] = useState<string | null>(target?.source ?? null);
  const [shown, setShown] = useState(PAGE);
  useEffect(() => {
    setSource(target?.source ?? null);
    setShown(PAGE);
  }, [target?.source, target?.tax]);

  const view = tax ? "tax" : "ledger";
  const query = useQuery<FinanceLedger>({
    queryKey: ["public-finance-ledger", view, language],
    enabled: !!target,
    queryFn: async () => {
      const url = `${ENDPOINT}?view=${view}${language === "tr" ? "&lang=tr" : ""}`;
      const response = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
      if (!response.ok) throw new Error(`Finance ledger request failed (${response.status})`);
      const body = await response.json();
      if (body?.ok !== true || !Array.isArray(body.items)) throw new Error("Unrecognised ledger response");
      return body;
    },
    staleTime: 4 * 60_000,
    retry: 1,
  });
  // The token-tax view names the same ids differently, so it keeps the server's words.
  const ledger = useMemo(() => query.data && (tax ? query.data : { ...query.data, sources: namedSources(query.data.sources, t) }), [query.data, tax, t]);

  const start = tax ? null : rangeStart(days);
  const list = useMemo(() => {
    if (!ledger) return null;
    const labels = new Map(ledger.sources.map((s) => [s.id, s.label]));
    const inRange = start ? ledger.items.filter((i) => i.date >= start) : ledger.items;
    const counts = new Map<string, { n: number; usd: number }>();
    for (const item of inRange) {
      const c = counts.get(item.source) ?? { n: 0, usd: 0 };
      c.n += 1;
      c.usd += item.counted === false ? 0 : item.usd;
      counts.set(item.source, c);
    }
    const chips = ledger.sources.filter((s) => counts.has(s.id)).map((s) => ({ id: s.id, label: s.label, ...counts.get(s.id)! }));
    // Revenue ranks by size; the token-tax lines keep the server's order and have no "All".
    if (!tax) chips.sort((a, b) => b.usd - a.usd);
    // The line that was tapped leads, so its chip is in view when the sheet opens.
    const opened = chips.findIndex((c) => c.id === target?.source);
    if (!tax && opened > 0) chips.unshift(...chips.splice(opened, 1));
    const active = tax ? (source && counts.has(source) ? source : chips[0]?.id ?? null) : source;
    const items = active ? inRange.filter((i) => i.source === active) : inRange;
    return {
      labels,
      chips,
      active,
      items,
      total: items.reduce((a, i) => a + (i.counted === false ? 0 : i.usd), 0),
      proven: items.filter((i) => i.ref).length,
      unavailable: ledger.sources.filter((s) => s.status === "unavailable"),
    };
  }, [ledger, start, source, tax, target?.source]);

  const rangeLabel = tax || days == null
    ? t("stats.ledger.allTime")
    : days === 1
      ? t("stats.money.today", { defaultValue: "today so far, UTC" })
      : t("stats.countries.window", { defaultValue: "last {{days}} days", days });

  const ink = { color: colors.foreground };
  const muted = { color: colors.mutedForeground };
  const line = { borderColor: colors.border };

  return (
    <SheetModal visible={!!target} onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t("common.close", { defaultValue: "Close" })} />
          <DraggableSheet
            onPullClose={onClose}
            dragArea="header"
            headerHeight={52}
            style={[styles.sheet, { paddingBottom: Math.max(20, insets.bottom + 8) }]}
            testID="finance-ledger-sheet"
          >
            <DrawerSurface />
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
            <View style={styles.head}>
              <Text style={[styles.title, ink, { flex: 1 }]}>{tax ? t("stats.taxLedger.title") : t("stats.ledger.title")}</Text>
            </View>

            {query.isPending ? (
              <PageContentSkeleton section shape="figures" count={5} style={{ paddingHorizontal: 0 }} />
            ) : !ledger || !list ? (
              <LoadErrorState compact onRetry={query.refetch} />
            ) : (
              <SheetScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ paddingBottom: 8 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {!tax ? (
                    <Chip label={t("stats.ledger.all")} active={list.active == null} onPress={() => { setSource(null); setShown(PAGE); }} />
                  ) : null}
                  {list.chips.map((chip) => (
                    <Chip
                      key={chip.id}
                      label={`${chip.label} · ${formatCount(chip.n)}`}
                      active={list.active === chip.id}
                      onPress={() => { setSource(chip.id); setShown(PAGE); }}
                    />
                  ))}
                </ScrollView>

                {list.items.length === 0 ? (
                  <Text style={[styles.body, muted, { paddingVertical: 16 }]}>{tax ? t("stats.taxLedger.empty") : t("stats.ledger.empty")}</Text>
                ) : (
                  <>
                  <Text style={[styles.small, muted, { marginTop: 10 }]}>
                    {tax
                      ? t("stats.taxLedger.summary", { entries: formatCount(list.items.length), total: formatUsd(list.total) })
                      : t("stats.ledger.summary", {
                          entries: formatCount(list.items.length),
                          total: formatUsd(list.total),
                          proven: formatCount(list.proven),
                          range: rangeLabel,
                        })}
                  </Text>
                  <View style={[styles.rows, line]}>
                    {list.items.slice(0, shown).map((item, i) => {
                      const url = proofUrl(ledger, item);
                      const proofId = item.ref?.tx ?? item.ref?.address;
                      const details = [
                        item.date,
                        formatAmount(item),
                        item.count
                          ? item.count === 1
                            ? t("stats.ledger.paymentOne")
                            : t("stats.ledger.payments", { n: formatCount(item.count) })
                          : null,
                        item.note,
                      ].filter(Boolean).join(" · ");
                      return (
                        <View key={`${item.date}-${item.source}-${proofId ?? i}-${i}`} style={[styles.row, i > 0 && styles.rowLine, line]}>
                          <View style={styles.rowTop}>
                            <Text style={[styles.body, ink, { flex: 1 }]} numberOfLines={1}>{list.labels.get(item.source) ?? item.source}</Text>
                            <Text style={[styles.body, ink]}>{item.priced === false ? t("stats.money.sourceUnavailable") : formatUsd(item.usd)}</Text>
                          </View>
                          <View style={styles.rowTop}>
                            <Text style={[styles.tiny, muted, { flex: 1 }]}>{details}</Text>
                            {url && proofId ? (
                              <Pressable onPress={() => openProof(url)} hitSlop={8} accessibilityRole="link" style={styles.proof}>
                                <Text style={[styles.tiny, muted]}>{item.ref!.chain === "bsc" ? "BscScan" : "BaseScan"}</Text>
                                <Icon name="ExternalLink" size={11} color={colors.mutedForeground} />
                              </Pressable>
                            ) : (
                              <Text style={[styles.tiny, muted, { opacity: 0.7 }]}>{t("stats.ledger.private")}</Text>
                            )}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                  </>
                )}

                {list.items.length > shown ? (
                  <Pressable
                    onPress={() => setShown((n) => n + PAGE * 4)}
                    accessibilityRole="button"
                    style={[styles.more, { borderColor: colors.border }]}
                  >
                    <Text style={[styles.small, ink]}>{t("stats.ledger.more", { left: formatCount(list.items.length - shown) })}</Text>
                  </Pressable>
                ) : null}

                <Text style={[styles.small, ink, styles.addressesTitle]}>{t("stats.ledger.addresses")}</Text>
                {ledger.addresses.map((a) => (
                  <View key={`${a.label}-${a.address}`} style={styles.address}>
                    <Text style={[styles.tiny, muted, { flex: 1 }]}>{a.label}</Text>
                    {a.chains.map((chain) => (
                      <Pressable
                        key={chain}
                        onPress={() => openProof(`${ledger.explorers[chain]}/address/${a.address}`)}
                        hitSlop={6}
                        accessibilityRole="link"
                        style={styles.proof}
                      >
                        <Text style={[styles.tiny, ink]}>{chain === "bsc" ? "BSC" : "Base"} {shortHash(a.address)}</Text>
                        <Icon name="ExternalLink" size={11} color={colors.mutedForeground} />
                      </Pressable>
                    ))}
                  </View>
                ))}

                {tax && ledger.notes?.length ? ledger.notes.map((note) => (
                  <Text key={note} style={[styles.tiny, muted, { marginTop: 6 }]}>{note}</Text>
                )) : null}
                <Text style={[styles.tiny, muted, { marginTop: 10 }]}>
                  {!tax ? t("stats.ledger.footnote") : ""}
                  {list.unavailable.length > 0
                    ? ` ${t("stats.ledger.missing", { sources: list.unavailable.map((s) => s.label).join(", ") })}`
                    : ""}
                </Text>
              </SheetScrollView>
            )}
          </DraggableSheet>
        </View>
      </GestureHandlerRootView>
    </SheetModal>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }} hitSlop={4}>
      {/* Fill on an inner View: filled Pressables get repainted by the theme. */}
      <View
        style={[
          styles.chip,
          active
            ? { backgroundColor: colors.foreground, borderColor: colors.foreground }
            : { borderColor: colors.border },
        ]}
      >
        <Text style={[styles.chipText, { color: active ? colors.background : colors.foreground }]} numberOfLines={1}>{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 10, overflow: "hidden" },
  handle: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, marginBottom: 12 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: 12 },
  title: { fontSize: 18, fontWeight: "700" },
  body: { fontSize: 14 },
  small: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  tiny: { fontSize: 11, lineHeight: 15 },
  chips: { gap: 6, paddingRight: 8 },
  chip: { height: 30, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, justifyContent: "center" },
  chipText: { fontSize: 12, fontWeight: "500" },
  rows: { marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { paddingVertical: 8, gap: 2 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  proof: { flexDirection: "row", alignItems: "center", gap: 4 },
  more: { marginTop: 10, borderWidth: 1, borderRadius: 12, paddingVertical: 9, alignItems: "center" },
  addressesTitle: { fontWeight: "600", marginTop: 16, marginBottom: 4 },
  address: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 3, flexWrap: "wrap" },
});
