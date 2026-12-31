import React, { useEffect, useMemo, useState } from "react";
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
} from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { DrawerSurface, GLASS_PANEL_CLEAR } from "../ui/SheetGlass";
import WhenOpened from "../ui/WhenOpened";
import { KitButton } from "../page/PageKit";
import { SHEET_GLASS_BORDER, SHEET_GLASS_FILL } from "../../theme/sheetGlass";
import { storageImageSource } from "../../libs/cdnImage";
import { groupOf, listingKey, SHOP_GROUPS, SHOP_INFO, shopText } from "../../libs/shop-providers";
import { stableListingId } from "../../libs/store-listing-id";
import { toastError, toastSuccess } from "../../libs/toast";
import { useListPrintShopProduct, usePrintShops, usePrintShopActions, usePrintShopProducts, useSiteKey } from "../../hooks/usePrintShop";
import type { PrintShop, PrintShopRow, ShopProvider } from "../../services/print-shop.service";
import { errorLine } from "../../libs/friendly-error";
import SheetModal from "../ui/SheetModal";
import KeyboardSpace from "../ui/KeyboardSpace";

/** The seller's listings, to tell what is already in the store and at what price. */
type Listed = { id: string; price: number }[];

const digits = (v: string) => v.replace(/[^0-9]/g, "");

function LinkText({ label, url }: { label: string; url: string }) {
  return (
    <Pressable onPress={() => void Linking.openURL(url).catch(() => {})} hitSlop={10} accessibilityRole="link" style={{ alignSelf: "flex-start" }}>
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

/** The button on My store. Hidden until the server knows about print shops. */
export default function PrintShopEntry({ storeId, listings }: { storeId: string; listings: Listed }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<ShopProvider | null>(null);
  const { data: shops } = usePrintShops();
  if (!shops?.length) return null;
  const shop = shops.length === 1 ? shops[0] : shops.find((s) => s.provider === picked);
  const name = shop && SHOP_INFO[shop.provider].name;
  const connected = shops.some((s) => s.connected);
  const canGoBack = !!shop && shops.length > 1;
  const close = () => setOpen(false);
  const back = () => (canGoBack ? setPicked(null) : close());
  return (
    <>
      <KitButton variant="quiet" label={connected ? t("printShop.myShops") : t("printShop.connectShop")} onPress={() => { setPicked(null); setOpen(true); }} style={{ marginTop: 8 }} />
      <WhenOpened open={open}>
        {() => (
          <SheetModal visible={open} onRequestClose={back}>
            <View style={styles.backdrop}>
              <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={t("common.close")} />
              <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
                <View style={[styles.sheet, GLASS_PANEL_CLEAR, { paddingBottom: insets.bottom + 16, maxHeight: height * 0.88 }]}>
                  <DrawerSurface />
                  <View style={styles.header}>
                    {canGoBack ? (
                      <Pressable onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("printShop.back")}>
                        <Icon name="ArrowLeft" size={20} color="#FFFFFF" />
                      </Pressable>
                    ) : null}
                    <Text style={styles.title} numberOfLines={1}>
                      {!shop ? t("printShop.title") : t(shopText(shop.provider, shop.connected ? "manage" : "connect"), { shop: name })}
                    </Text>
                    <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("common.close")}>
                      <Icon name="X" size={20} color="#A1A1AA" />
                    </Pressable>
                  </View>
                  {/* A new screen starts at its top. */}
                  <ScrollView key={`${shop?.provider}-${shop?.connected}`} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 18 }}>
                    {!shop ? (
                      <Shops shops={shops} onPick={setPicked} />
                    ) : (
                      <>
                        {shop.managed ? <Text style={styles.body}>{t("printShop.managed")}</Text> : null}
                        {shop.connected ? (
                          <>
                            {shop.managed ? null : <Settings key={shop.provider} shop={shop} />}
                            <Products storeId={storeId} provider={shop.provider} listings={listings} />
                            {shop.managed ? null : <Disconnect provider={shop.provider} />}
                          </>
                        ) : shop.managed ? null : (
                          <Connect key={shop.provider} provider={shop.provider} />
                        )}
                      </>
                    )}
                  </ScrollView>
                  <KeyboardSpace />
                </View>
              </KeyboardAvoidingView>
            </View>
          </SheetModal>
        )}
      </WhenOpened>
    </>
  );
}

function Shops({ shops, onPick }: { shops: PrintShop[]; onPick: (provider: ShopProvider) => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Text style={styles.body}>{t("printShop.pick")}</Text>
      {SHOP_GROUPS.filter((group) => shops.some((s) => groupOf(s.provider) === group)).map((group) => (
        <View key={group}>
          <Text style={styles.label}>{t(`printShop.${group}`)}</Text>
          {shops.filter((s) => groupOf(s.provider) === group).map((s, i) => (
            <Pressable key={s.provider} onPress={() => onPick(s.provider)} accessibilityRole="button">
              <View style={[styles.shop, i > 0 && styles.divided]}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.strong}>{SHOP_INFO[s.provider].built ? t("printShop.siteOwn") : SHOP_INFO[s.provider].name}</Text>
                  {s.connected && s.storeName ? <Text style={styles.small} numberOfLines={1}>{s.storeName}</Text> : null}
                </View>
                {s.connected ? <Text style={styles.small}>{s.enabled === false ? t("printShop.off") : t("printShop.on")}</Text> : null}
                <Icon name="ChevronRight" size={18} color="#D4D4D8" />
              </View>
            </Pressable>
          ))}
        </View>
      ))}
    </>
  );
}

const moneyKey = (provider: ShopProvider) => (SHOP_INFO[provider].ownStock ? "printShop.moneyOwn" : "printShop.money");

function Connect({ provider }: { provider: ShopProvider }) {
  const { t } = useTranslation();
  const { connect } = usePrintShopActions(provider);
  const { name: shop, steps, fields, ownStock, built } = SHOP_INFO[provider];
  const site = useSiteKey(!!built);
  const [typed, setTyped] = useState<Record<string, string>>({});
  return (
    <>
      <Text style={styles.body}>{ownStock ? t(shopText(provider, "bodyOwn"), { shop }) : t("printShop.body", { shop })}</Text>
      <View style={{ gap: 14 }}>
        {steps.map((step, i) => (
          <View key={step.text} style={{ flexDirection: "row", gap: 12 }}>
            <Text style={[styles.strong, { width: 12 }]}>{i + 1}</Text>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.text}>{t(`printShop.${step.text}`, { shop })}</Text>
              {step.href ? <LinkText label={t("printShop.openPrintful", { shop })} url={step.href} /> : null}
              {step.copy ? <CopyButton what={step.copy} text={site.data?.[step.copy]} /> : null}
            </View>
          </View>
        ))}
      </View>
      {fields.map((f) => (
        <View key={f.name}>
          <Text style={styles.label}>{t(`printShop.${f.label}`, { shop })}</Text>
          <TextInput
            value={typed[f.name] ?? ""} onChangeText={(v) => setTyped((was) => ({ ...was, [f.name]: v }))} secureTextEntry={!!f.secret}
            autoCapitalize="none" autoCorrect={false} autoComplete="off" accessibilityLabel={t(`printShop.${f.label}`, { shop })} style={styles.input}
          />
        </View>
      ))}
      <Text style={styles.body}>{t(moneyKey(provider), { shop })}</Text>
      {built ? <Text style={styles.body}>{t("printShop.siteLogins")}</Text> : null}
      {site.isLoadingError ? (
        <>
          <Text style={styles.body}>{errorLine(site.error)}</Text>
          <KitButton variant="quiet" label={t("common.retry")} disabled={site.isFetching} onPress={() => void site.refetch()} />
        </>
      ) : null}
      {connect.isPending ? (
        <Busy />
      ) : (
        <KitButton
          label={t(shopText(provider, "submit"), { shop })} disabled={!fields.every((f) => typed[f.name]?.trim())}
          onPress={() => connect.mutate(typed, { onSuccess: () => setTyped({}), onError: (e) => toastError(e) })}
        />
      )}
    </>
  );
}

function CopyButton({ what, text }: { what: "guide" | "key"; text?: string }) {
  const { t } = useTranslation();
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(text!);
      toastSuccess(what === "key" ? t("printShop.siteKeyCopied") : t("printShop.siteGuideCopied"));
    } catch (e) {
      toastError(e as Error);
    }
  };
  return (
    <KitButton
      fit variant="quiet" disabled={!text} onPress={() => void copy()} style={{ alignSelf: "flex-start" }}
      label={what === "key" ? t("printShop.siteCopyKey") : t("printShop.siteCopyGuide")}
    />
  );
}

/** What the site had to prove before it was connected. */
function SiteChecks() {
  const { t } = useTranslation();
  const { data, hasNextPage } = usePrintShopProducts("website");
  const found = data?.pages.reduce((n, page) => n + page.products.length, 0);
  return (
    <View style={{ gap: 8 }}>
      {[t("printShop.siteYours"), t("printShop.siteFound", { n: found === undefined ? "…" : `${found}${hasNextPage ? "+" : ""}` }), t("printShop.siteTested")].map((line) => (
        <View key={line} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name="Check" size={16} color="#FFFFFF" />
          <Text style={styles.text}>{line}</Text>
        </View>
      ))}
    </View>
  );
}

const Busy = () => <PageContentSkeleton section count={4} style={{ paddingHorizontal: 0, paddingVertical: 12 }} />;

function Settings({ shop }: { shop: PrintShop }) {
  const { t } = useTranslation();
  const { update } = usePrintShopActions(shop.provider);
  const { name, ownStock, built } = SHOP_INFO[shop.provider];
  const dailyLabel = ownStock ? t("printShop.dailyOwn") : t("printShop.dailyLimit", { shop: name });
  const [daily, setDaily] = useState(String(shop.dailyLimitUsd ?? ""));
  const [weekly, setWeekly] = useState(String(shop.perPersonWeekly ?? ""));
  const changed = daily !== String(shop.dailyLimitUsd) || weekly !== String(shop.perPersonWeekly);
  const onError = (e: unknown) => toastError(e as Error);
  return (
    <>
      <View>
        <Text style={styles.strong} numberOfLines={1}>{t("printShop.connected", { name: shop.storeName })}</Text>
        <Text style={styles.small}>{t(shopText(shop.provider, "tokenEnding"), { hint: shop.keyHint })}</Text>
      </View>
      <SwitchLine style={styles.between}>
        <Text style={styles.text}>{t("printShop.takingOrders")}</Text>
        <CustomSwitch
          value={!!shop.enabled} disabled={update.isPending} onValueChange={(enabled) => update.mutate({ enabled }, { onError })}
          accessibilityLabel={t("printShop.takingOrders")}
        />
      </SwitchLine>
      {built ? <SiteChecks /> : null}
      <Text style={styles.body}>{t(moneyKey(shop.provider), { shop: name })}</Text>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{dailyLabel}</Text>
          <TextInput value={daily} onChangeText={(v) => setDaily(digits(v))} keyboardType="number-pad" accessibilityLabel={dailyLabel} style={styles.input} />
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

function Products({ storeId, provider, listings }: { storeId: string; provider: ShopProvider; listings: Listed }) {
  const { t } = useTranslation();
  const { name: shop, products: href } = SHOP_INFO[provider];
  const { data, isPending, isLoadingError, error, refetch, isFetching, hasNextPage, fetchNextPage, isFetchingNextPage } = usePrintShopProducts(provider);
  const rows = useMemo(() => data?.pages.flatMap((page) => page.products) ?? [], [data]);
  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.strong}>{t(shopText(provider, "products"), { shop })}</Text>
      {isPending ? (
        [0, 1, 2].map((i) => <View key={i} style={styles.bone} />)
      ) : isLoadingError ? (
        <>
          <Text style={styles.body}>{errorLine(error)}</Text>
          <KitButton variant="quiet" label={t("common.retry")} disabled={isFetching} onPress={() => void refetch()} />
        </>
      ) : rows.length === 0 ? (
        <>
          <Text style={styles.body}>{t(shopText(provider, "empty"), { shop })}</Text>
          {href ? <LinkText label={t("printShop.openPrintful", { shop })} url={href} /> : null}
        </>
      ) : (
        rows.map((row) => <ProductRow key={row.id} row={row} storeId={storeId} provider={provider} listings={listings} />)
      )}
      {hasNextPage ? (
        <KitButton variant="quiet" label={t("printShop.more")} disabled={isFetchingNextPage} onPress={() => void fetchNextPage()} />
      ) : null}
    </View>
  );
}

function ProductRow({ row, storeId, provider, listings }: { row: PrintShopRow; storeId: string; provider: ShopProvider; listings: Listed }) {
  const { t } = useTranslation();
  const add = useListPrintShopProduct(storeId, provider);
  const [listingId, setListingId] = useState("");
  /** Set once the shop turned out to have no price. */
  const [price, setPrice] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void stableListingId(storeId, listingKey(provider, row.id)).then((id) => { if (live) setListingId(id); });
    return () => { live = false; };
  }, [storeId, provider, row.id]);
  const mine = listings.find((l) => l.id === listingId);
  const listed = !!mine;
  const submit = () => add.mutate({ productId: row.id, listed, price: Number(price) || undefined }, {
    onSuccess: ({ ask }) => {
      if (ask !== undefined) return setPrice(String(mine?.price ?? ask ?? ""));
      setPrice(null);
      toastSuccess(listed ? t(shopText(provider, "updated"), { shop: SHOP_INFO[provider].name }) : t("printShop.added"));
    },
    onError: (e) => toastError(e),
  });
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={styles.thumb}>
          {row.image ? <Image source={storageImageSource(row.image, 56)} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.strong} numberOfLines={1}>{row.title}</Text>
          {row.options > 1 ? <Text style={styles.small}>{t("printShop.options", { n: row.options })}</Text> : null}
        </View>
        <KitButton
          fit variant={listed ? "quiet" : "primary"} disabled={!listingId || add.isPending || (price !== null && !(Number(price) > 0))}
          label={listed ? t("printShop.update") : t("printShop.add")} onPress={submit}
        />
      </View>
      {price !== null ? (
        <View>
          <Text style={styles.label}>{t("printShop.price")}</Text>
          <TextInput
            value={price} onChangeText={(v) => setPrice(v.replace(",", ".").replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" autoFocus
            accessibilityLabel={t("printShop.price")} style={styles.input}
          />
        </View>
      ) : null}
    </View>
  );
}

function Disconnect({ provider }: { provider: ShopProvider }) {
  const { t } = useTranslation();
  const { disconnect } = usePrintShopActions(provider);
  const { name: shop } = SHOP_INFO[provider];
  return (
    <KitButton
      variant="quiet" label={t("printShop.disconnect")} disabled={disconnect.isPending}
      onPress={() => Alert.alert(t("printShop.disconnect"), t(shopText(provider, "disconnectAsk"), { shop }), [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("printShop.disconnect"), style: "destructive",
          onPress: () => disconnect.mutate(undefined, {
            onSuccess: () => toastSuccess(t(shopText(provider, "disconnected"), { shop })),
            onError: (e) => toastError(e),
          }),
        },
      ])}
    />
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: SHEET_GLASS_FILL, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: 1, borderColor: SHEET_GLASS_BORDER,
    paddingHorizontal: 18, paddingTop: 16,
  },
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  title: { flex: 1, color: "#FFFFFF", fontSize: 18, fontWeight: "700" },
  strong: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  text: { color: "#FFFFFF", fontSize: 14, lineHeight: 20 },
  body: { color: "#D4D4D8", fontSize: 13.5, lineHeight: 19 },
  small: { color: "#D4D4D8", fontSize: 12, lineHeight: 17, marginTop: 2 },
  link: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", textDecorationLine: "underline" },
  label: { color: "#D4D4D8", fontSize: 12, fontWeight: "600", marginBottom: 6 },
  input: {
    backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 10, color: "#FFFFFF", fontSize: 14,
  },
  shop: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.14)" },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  bone: { height: 56, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.05)" },
  thumb: { width: 56, height: 56, borderRadius: 10, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.08)" },
});
