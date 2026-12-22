import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, useWindowDimensions, View,
} from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import SheetGlass, { GLASS_PANEL_CLEAR, useDrawerGlass } from "../ui/SheetGlass";
import WhenOpened from "../ui/WhenOpened";
import { KitButton } from "../page/PageKit";
import { SHEET_GLASS_BORDER, SHEET_GLASS_FILL } from "../../theme/sheetGlass";
import { storageImageSource } from "../../libs/cdnImage";
import { stableListingId } from "../../libs/store-listing-id";
import { toastError, toastSuccess } from "../../libs/toast";
import { useListPrintShopProduct, usePrintShop, usePrintShopActions, usePrintShopProducts } from "../../hooks/usePrintShop";
import type { PrintShop, PrintShopRow } from "../../services/print-shop.service";

const PRINTFUL_STORES = "https://www.printful.com/dashboard/store";
const PRINTFUL_TOKENS = "https://developers.printful.com/tokens";

const digits = (v: string) => v.replace(/[^0-9]/g, "");

function LinkText({ label, url }: { label: string; url: string }) {
  return (
    <Pressable onPress={() => void Linking.openURL(url).catch(() => {})} hitSlop={10} accessibilityRole="link" style={{ alignSelf: "flex-start" }}>
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

/** The button on My store. Hidden until the server knows about print shops. */
export default function PrintShopEntry({ storeId, listingIds }: { storeId: string; listingIds: string[] }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const glassPanel = useDrawerGlass();
  const [open, setOpen] = useState(false);
  const { data: shop } = usePrintShop();
  if (!shop) return null;
  const close = () => setOpen(false);
  return (
    <>
      <KitButton variant="quiet" label={shop.connected ? t("printShop.manage") : t("printShop.connect")} onPress={() => setOpen(true)} style={{ marginTop: 8 }} />
      <WhenOpened open={open}>
        {() => (
          <Modal visible={open} animationType="slide" transparent onRequestClose={close}>
            <View style={styles.backdrop}>
              <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={t("common.close")} />
              <KeyboardAvoidingView behavior="padding">
                <View style={[styles.sheet, glassPanel && GLASS_PANEL_CLEAR, { paddingBottom: insets.bottom + 16, maxHeight: height * 0.88 }]}>
                  {glassPanel ? <SheetGlass /> : null}
                  <View style={styles.header}>
                    <Text style={styles.title}>{shop.connected ? t("printShop.manage") : t("printShop.title")}</Text>
                    <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("common.close")}>
                      <Icon name="X" size={20} color="#A1A1AA" />
                    </Pressable>
                  </View>
                  <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 18 }}>
                    {shop.managed ? <Text style={styles.body}>{t("printShop.managed")}</Text> : null}
                    {shop.connected ? (
                      <>
                        {shop.managed ? null : <Settings shop={shop} />}
                        <Products storeId={storeId} listingIds={listingIds} />
                        {shop.managed ? null : <Disconnect />}
                      </>
                    ) : shop.managed ? null : (
                      <Connect />
                    )}
                  </ScrollView>
                </View>
              </KeyboardAvoidingView>
            </View>
          </Modal>
        )}
      </WhenOpened>
    </>
  );
}

function Connect() {
  const { t } = useTranslation();
  const { connect } = usePrintShopActions();
  const [key, setKey] = useState("");
  const steps = [
    { text: t("printShop.step1"), url: PRINTFUL_STORES, label: t("printShop.openPrintful") },
    { text: t("printShop.step2") },
    { text: t("printShop.step3"), url: PRINTFUL_TOKENS, label: t("printShop.openTokens") },
  ];
  return (
    <>
      <Text style={styles.body}>{t("printShop.body")}</Text>
      <View style={{ gap: 14 }}>
        {steps.map((step, i) => (
          <View key={step.text} style={{ flexDirection: "row", gap: 12 }}>
            <Text style={[styles.strong, { width: 12 }]}>{i + 1}</Text>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.text}>{step.text}</Text>
              {step.url ? <LinkText label={step.label} url={step.url} /> : null}
            </View>
          </View>
        ))}
      </View>
      <View>
        <Text style={styles.label}>{t("printShop.token")}</Text>
        <TextInput
          value={key} onChangeText={setKey} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off"
          accessibilityLabel={t("printShop.token")} style={styles.input}
        />
      </View>
      <Text style={styles.body}>{t("printShop.money")}</Text>
      {connect.isPending ? (
        <Busy />
      ) : (
        <KitButton
          label={t("printShop.connect")} disabled={!key.trim()}
          onPress={() => connect.mutate(key.trim(), { onSuccess: () => setKey(""), onError: (e) => toastError(e) })}
        />
      )}
    </>
  );
}

const Busy = () => <View style={styles.busy}><ActivityIndicator color="#A1A1AA" /></View>;

function Settings({ shop }: { shop: PrintShop }) {
  const { t } = useTranslation();
  const { update } = usePrintShopActions();
  const [daily, setDaily] = useState(String(shop.dailyLimitUsd ?? ""));
  const [weekly, setWeekly] = useState(String(shop.perPersonWeekly ?? ""));
  const changed = daily !== String(shop.dailyLimitUsd) || weekly !== String(shop.perPersonWeekly);
  const onError = (e: unknown) => toastError(e as Error);
  return (
    <>
      <View>
        <Text style={styles.strong} numberOfLines={1}>{t("printShop.connected", { name: shop.storeName })}</Text>
        <Text style={styles.small}>{t("printShop.tokenEnding", { hint: shop.keyHint })}</Text>
      </View>
      <View style={styles.between}>
        <Text style={styles.text}>{t("printShop.takingOrders")}</Text>
        <Switch
          value={!!shop.enabled} disabled={update.isPending} onValueChange={(enabled) => update.mutate({ enabled }, { onError })}
          accessibilityLabel={t("printShop.takingOrders")}
          trackColor={{ false: "#3F3F46", true: "#FFFFFF" }} thumbColor={shop.enabled ? "#000000" : "#A1A1AA"}
        />
      </View>
      <Text style={styles.body}>{t("printShop.money")}</Text>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{t("printShop.dailyLimit")}</Text>
          <TextInput value={daily} onChangeText={(v) => setDaily(digits(v))} keyboardType="number-pad" accessibilityLabel={t("printShop.dailyLimit")} style={styles.input} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{t("printShop.weeklyLimit")}</Text>
          <TextInput value={weekly} onChangeText={(v) => setWeekly(digits(v))} keyboardType="number-pad" accessibilityLabel={t("printShop.weeklyLimit")} style={styles.input} />
        </View>
      </View>
      {changed ? (
        <KitButton
          variant="quiet" label={t("printShop.save")} disabled={!daily || !weekly || update.isPending}
          onPress={() => update.mutate(
            { dailyLimitUsd: Number(daily), perPersonWeekly: Number(weekly) },
            { onSuccess: () => toastSuccess(t("printShop.saved")), onError },
          )}
        />
      ) : null}
      <Text style={styles.small}>
        {t("printShop.spent", { used: `$${(shop.spentTodayUsd ?? 0).toFixed(2)}`, limit: `$${shop.dailyLimitUsd}` })}
      </Text>
    </>
  );
}

function Products({ storeId, listingIds }: { storeId: string; listingIds: string[] }) {
  const { t } = useTranslation();
  const { data, isPending, isError, error, refetch, isFetching, hasNextPage, fetchNextPage, isFetchingNextPage } = usePrintShopProducts(true);
  const rows = useMemo(() => data?.pages.flatMap((page) => page.products) ?? [], [data]);
  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.strong}>{t("printShop.products")}</Text>
      {isPending ? (
        [0, 1, 2].map((i) => <View key={i} style={styles.bone} />)
      ) : isError ? (
        <>
          <Text style={styles.body}>{error.message}</Text>
          <KitButton variant="quiet" label={t("common.retry")} disabled={isFetching} onPress={() => void refetch()} />
        </>
      ) : rows.length === 0 ? (
        <>
          <Text style={styles.body}>{t("printShop.empty")}</Text>
          <LinkText label={t("printShop.openPrintful")} url={PRINTFUL_STORES} />
        </>
      ) : (
        rows.map((row) => <ProductRow key={row.id} row={row} storeId={storeId} listingIds={listingIds} />)
      )}
      {hasNextPage ? (
        <KitButton variant="quiet" label={t("printShop.more")} disabled={isFetchingNextPage} onPress={() => void fetchNextPage()} />
      ) : null}
    </View>
  );
}

function ProductRow({ row, storeId, listingIds }: { row: PrintShopRow; storeId: string; listingIds: string[] }) {
  const { t } = useTranslation();
  const add = useListPrintShopProduct(storeId);
  const [listingId, setListingId] = useState("");
  useEffect(() => {
    let live = true;
    void stableListingId(storeId, `print-shop:${row.id}`).then((id) => { if (live) setListingId(id); });
    return () => { live = false; };
  }, [storeId, row.id]);
  const listed = listingIds.includes(listingId);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={styles.thumb}>
        {row.image ? <Image source={storageImageSource(row.image, 56)} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.strong} numberOfLines={1}>{row.title}</Text>
        <Text style={styles.small}>{t("printShop.options", { n: row.options })}</Text>
      </View>
      <KitButton
        fit variant={listed ? "quiet" : "primary"} disabled={!listingId || add.isPending}
        label={listed ? t("printShop.update") : t("printShop.add")}
        onPress={() => add.mutate({ productId: row.id, listed }, {
          onSuccess: () => toastSuccess(listed ? t("printShop.updated") : t("printShop.added")),
          onError: (e) => toastError(e),
        })}
      />
    </View>
  );
}

function Disconnect() {
  const { t } = useTranslation();
  const { disconnect } = usePrintShopActions();
  return (
    <KitButton
      variant="quiet" label={t("printShop.disconnect")} disabled={disconnect.isPending}
      onPress={() => Alert.alert(t("printShop.disconnect"), t("printShop.disconnectAsk"), [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("printShop.disconnect"), style: "destructive",
          onPress: () => disconnect.mutate(undefined, {
            onSuccess: () => toastSuccess(t("printShop.disconnected")),
            onError: (e) => toastError(e),
          }),
        },
      ])}
    />
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: SHEET_GLASS_FILL, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: 1, borderColor: SHEET_GLASS_BORDER,
    paddingHorizontal: 18, paddingTop: 16,
  },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  title: { color: "#FFFFFF", fontSize: 17, fontWeight: "700" },
  strong: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  text: { color: "#FFFFFF", fontSize: 14, lineHeight: 20 },
  body: { color: "#D4D4D8", fontSize: 13.5, lineHeight: 19 },
  small: { color: "#D4D4D8", fontSize: 12, lineHeight: 17, marginTop: 2 },
  link: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", textDecorationLine: "underline" },
  label: { color: "#D4D4D8", fontSize: 12, fontWeight: "600", marginBottom: 6 },
  input: {
    backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 10, color: "#FFFFFF", fontSize: 14,
  },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  busy: { height: 42, alignItems: "center", justifyContent: "center" },
  bone: { height: 56, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.05)" },
  thumb: { width: 56, height: 56, borderRadius: 10, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.08)" },
});
