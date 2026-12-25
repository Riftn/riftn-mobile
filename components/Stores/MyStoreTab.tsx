import EntityCover from '../covers/EntityCover';
import { StoreImport } from "./StoreImport";
import PrintShopEntry from "./PrintShopSheet";
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
/**
 * MyStoreTab
 * ==========
 * Native port of the web MyStoreTab + SetupStoreFlow + CreateListingDrawer.
 * Seller dashboard: create/edit a store, create listings with image upload,
 * archive / mark-sold, and work through incoming orders.
 *
 * Same Supabase tables and same `store-media` bucket as web — images are picked
 * with expo-image-picker and uploaded via `uploadStoreMedia` (fetch → Blob),
 * since React Native has no File object.
 */
import { appLocale } from "../../libs/date.util";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { POD_PROVIDERS, detectPodProvider, parsePodUrl, type PodProvider } from "../../libs/pod-providers";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Modal,
  KeyboardAvoidingView,
  Switch,
  Alert,
  Platform,
  useWindowDimensions,
} from "react-native";
import { DeHubLoader } from "../DeHubLoader";
import { Image } from "expo-image";
import { storageImage, storageImageSource } from "../../libs/cdnImage";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import Avatar from "../common/Avatar";
import { runWithPermissions } from "../../libs/permissions.util";
import { toastError, toastSuccess } from "../../libs/toast";
import { formatCount } from "../../libs/format-count";
import { ChipRow, MarketChip } from "../NftMarket/MarketChips";
import { KitButton, PageEmpty } from "../page/PageKit";
import { ShowEmpty, ShowHeroButton } from "../page/Showroom";
import { PagePanel } from "../page/TileCard";
import { GlowTabs } from "../ui/GlowTabs";
import {
  useMyStores,
  useMyListings,
  useMyOrders,
  useCreateStore,
  useUpdateStore,
  useCreateListing,
  useUpdateListing,
  useUpdateOrderStatus,
  uploadStoreMedia,
  type Store,
  type StoreListing,
  type StoreOrder,
} from "../../hooks/useStores";
import { sanitizeAmountInput } from "../../libs/amount-input";
import { SHEET_GLASS_FILL, SHEET_GLASS_BORDER } from "../../theme/sheetGlass";
import SheetGlass, { GLASS_PANEL_CLEAR, useDrawerGlass } from "../ui/SheetGlass";
import WhenOpened from "../ui/WhenOpened";
import ListingOptionsEditor from "./ListingOptionsEditor";
import { MAX_LISTING_PHOTOS, fromDrafts, toDrafts, type VariantDraft } from "../../libs/store-variants";
import { shareWithRef } from "../../libs/shareRef";
import { ShareLinks } from "../../navigation/linking.config";

type SubTab = "listings" | "orders" | "purchases";

const LISTING_CATEGORIES = ["digital", "merch", "art", "service", "other"];

const CONDITIONS = ["new", "used", "refurbished"];
const MAX_IMAGES = MAX_LISTING_PHOTOS;

// One formatter per language: toLocaleString builds a new one on every call,
// which is slow on Hermes, and every listing and order row prints a price.
let moneyFormat: { locale: string | undefined; format: Intl.NumberFormat } | null = null;
function money(n: number): string {
  const v = Number(n) || 0;
  const locale = appLocale();
  if (!moneyFormat || moneyFormat.locale !== locale) {
    moneyFormat = {
      locale,
      format: new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    };
  }
  return `$${moneyFormat.format.format(v)}`;
}

async function pickImage(): Promise<string | null> {
  let uri: string | null = null;
  await runWithPermissions(["photos"], async () => {
    const mediaTypesCompat: any = (ImagePicker as any).MediaType
      ? [(ImagePicker as any).MediaType.image]
      : ImagePicker.MediaTypeOptions.Images;
    const pick = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: mediaTypesCompat,
      allowsEditing: true,
      quality: 0.85,
    });
    if (!pick.canceled && pick.assets?.[0]?.uri) uri = pick.assets[0].uri;
  });
  return uri;
}

/** Several product photos in one go (no crop step: the gallery shows them square). */
async function pickImages(limit: number): Promise<string[]> {
  let uris: string[] = [];
  await runWithPermissions(["photos"], async () => {
    const mediaTypesCompat: any = (ImagePicker as any).MediaType
      ? [(ImagePicker as any).MediaType.image]
      : ImagePicker.MediaTypeOptions.Images;
    const pick = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: mediaTypesCompat,
      allowsMultipleSelection: limit > 1,
      selectionLimit: limit,
      quality: 0.85,
    });
    if (!pick.canceled) uris = (pick.assets ?? []).map((a) => a.uri).filter(Boolean).slice(0, limit);
  });
  return uris;
}

// ── Store setup / edit ──────────────────────────────────────────────────────

const StoreForm: React.FC<{
  visible: boolean;
  existing?: Store | null;
  onCreated?: (id: string) => void;
  onClose: () => void;
  onDismiss?: () => void;
}> = ({ visible, existing, onCreated, onClose, onDismiss }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const glassPanel = useDrawerGlass();
  const createStore = useCreateStore();
  const updateStore = useUpdateStore();
  const [name, setName] = useSurfaceDraft("store:name", existing?.name ?? "", existing?.id ?? "new");
  const [description, setDescription] = useSurfaceDraft("components/Stores/MyStoreTab.tsx:description:0", existing?.description ?? "", existing?.id ?? "new");
  const [avatarUrl, setAvatarUrl] = useState(existing?.avatar_url ?? "");
  const [bannerUrl, setBannerUrl] = useState(existing?.banner_url ?? "");
  const { width: windowWidth } = useWindowDimensions();
  const [uploading, setUploading] = useState<"avatar" | "banner" | null>(null);

  // Re-seed when the sheet opens for a different store
  React.useEffect(() => {
    if (!visible) return;
    setName.initialize(existing?.name ?? "");
    setDescription.initialize(existing?.description ?? "");
    setAvatarUrl(existing?.avatar_url ?? "");
    setBannerUrl(existing?.banner_url ?? "");
  }, [visible, existing, setDescription, setName]);

  const upload = useCallback(async (which: "avatar" | "banner") => {
    const uri = await pickImage();
    if (!uri) return;
    setUploading(which);
    try {
      const url = await uploadStoreMedia(uri, "stores");
      if (which === "avatar") setAvatarUrl(url);
      else setBannerUrl(url);
    } catch (e: any) {
      toastError(e, t("stores.uploadFailed"));
    } finally {
      setUploading(null);
    }
  }, [t]);

  const busy = createStore.isPending || updateStore.isPending || !!uploading;

  const submit = useCallback(() => {
    if (!name.trim()) return;
    if (existing) {
      updateStore.mutate(
        {
          id: existing.id,
          name: name.trim(),
          description: description.trim(),
          avatar_url: avatarUrl || undefined,
          banner_url: bannerUrl || undefined,
        },
        { onSuccess: () => { setName.complete(name, name); setDescription.complete(description, description); onClose(); } },
      );
    } else {
      createStore.mutate(
        {
          name: name.trim(),
          description: description.trim(),
          avatar_url: avatarUrl || undefined,
          banner_url: bannerUrl || undefined,
        },
        { onSuccess: store => { onCreated?.(store.id); setName.complete(name, name); setDescription.complete(description, description); onClose(); } },
      );
    }
  }, [name, description, avatarUrl, bannerUrl, existing, createStore, updateStore, onCreated, onClose, setDescription, setName]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose} onDismiss={onDismiss}>
      <View style={styles.backdrop}>
        <KeyboardAvoidingView behavior="padding">
          <View style={[styles.sheet, glassPanel && GLASS_PANEL_CLEAR, { paddingBottom: insets.bottom + 16 }]}>
            {glassPanel ? <SheetGlass /> : null}
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>
                {existing ? t("stores.editStore") : t("stores.createYourStore")}
              </Text>
              <Pressable
                onPress={onClose}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={t("common.close")}
              >
                <Icon name="X" size={20} color="#A1A1AA" />
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Pressable
                style={styles.bannerPick}
                onPress={() => upload("banner")}
                accessibilityRole="button"
              >
                {bannerUrl ? (
                  <Image source={storageImageSource(bannerUrl, windowWidth)} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : null}
                <View className="dark-surface" style={styles.pickOverlay}>
                  {uploading === "banner" ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <Icon name="ImagePlus" size={18} color="#FFFFFF" />
                      <Text style={styles.pickText}>{t("stores.banner")}</Text>
                    </>
                  )}
                </View>
              </Pressable>

              {/* Icon-only tile: without a label a screen reader just says "button". */}
              <Pressable
                style={styles.avatarPick}
                onPress={() => upload("avatar")}
                accessibilityRole="button"
                accessibilityLabel={t("dex.pool.changeImage")}
              >
                {avatarUrl ? (
                  <Image source={storageImageSource(avatarUrl, 64)} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : null}
                <View className="dark-surface" style={styles.pickOverlay}>
                  {uploading === "avatar" ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Icon name="ImagePlus" size={16} color="#FFFFFF" />
                  )}
                </View>
              </Pressable>

              <Text style={styles.label}>{t("stores.storeName")}</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder={t("stores.storeNamePlaceholder")}
                placeholderTextColor="#8B8D90"
                style={styles.input}
              />

              <Text style={styles.label}>{t("stores.description")}</Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder={t("stores.storeDescriptionPlaceholder")}
                placeholderTextColor="#8B8D90"
                multiline
                style={[styles.input, styles.textarea]}
              />
            </ScrollView>

            <Pressable
              onPress={submit}
              disabled={!name.trim() || busy}
              style={[styles.primaryBtn, (!name.trim() || busy) && styles.disabled]}
            >
              {busy ? (
                <ActivityIndicator color="#000000" />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {existing ? t("stores.saveChanges") : t("stores.createStore")}
                </Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

// ── Listing form ────────────────────────────────────────────────────────────

const ListingForm: React.FC<{
  visible: boolean;
  storeId: string;
  onClose: () => void;
  /** Set to edit an existing listing instead of creating one. */
  editing?: StoreListing | null;
}> = ({ visible, storeId, onClose, editing }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const glassPanel = useDrawerGlass();
  const createListing = useCreateListing();
  const updateListing = useUpdateListing();
  // Edits keep their own drafts so they never mix with a half-written new listing.
  const draftId = editing ? `edit:${editing.id}` : storeId;
  const [title, setTitle] = useSurfaceDraft("components/Stores/MyStoreTab.tsx:title", "", draftId);
  const [description, setDescription] = useSurfaceDraft("components/Stores/MyStoreTab.tsx:description:1", "", draftId);
  const [price, setPrice] = useSurfaceDraft("components/Stores/MyStoreTab.tsx:price", "", draftId);
  const [category, setCategory] = useState("other");
  const [condition, setCondition] = useState("new");
  const [isDigital, setIsDigital] = useState(false);
  const [shippingInfo, setShippingInfo] = useSurfaceDraft("components/Stores/MyStoreTab.tsx:shippingInfo", "", draftId);
  const [stockQty, setStockQty] = useSurfaceDraft("components/Stores/MyStoreTab.tsx:stockQty", "", draftId);
  const [images, setImages] = useState<string[]>([]);
  const [options, setOptions] = useState<VariantDraft[]>([]);
  const [uploading, setUploading] = useState(false);
  const [isPod, setIsPod] = useState(false);
  const [podUrl, setPodUrl] = useSurfaceDraft("components/Stores/MyStoreTab.tsx:podUrl", "", draftId);
  const [podProvider, setPodProvider] = useState<PodProvider>("other");

  const reset = useCallback(() => {
    setIsPod(false);
    setPodUrl.complete(podUrl, "");
    setPodProvider("other");
    setTitle.complete(title, "");
    setDescription.complete(description, "");
    setPrice.complete(price, "");
    setCategory("other");
    setCondition("new");
    setIsDigital(false);
    setShippingInfo.complete(shippingInfo, "");
    setStockQty.complete(stockQty, "");
    setImages([]);
    setOptions([]);
  }, [setDescription, setPodUrl, setPrice, setShippingInfo, setStockQty, setTitle, description, podUrl, price, shippingInfo, stockQty, title]);

  useEffect(() => {
    if (!visible || !editing) return;
    setTitle.initialize(editing.title || "");
    setDescription.initialize(editing.description || "");
    setPrice.initialize(editing.price != null ? String(editing.price) : "");
    setCategory(editing.category || "other");
    setCondition(editing.condition || "new");
    setIsDigital(!!editing.is_digital);
    setShippingInfo.initialize(editing.shipping_info || "");
    setStockQty.initialize(editing.stock_quantity != null ? String(editing.stock_quantity) : "");
    setImages(Array.isArray(editing.images) ? (editing.images as string[]) : []);
    setOptions(toDrafts(editing.variants));
    setIsPod(!!editing.external_url);
    setPodUrl.initialize(editing.external_url || "");
    setPodProvider(((editing.pod_provider as PodProvider) || "other"));
  }, [visible, editing, setTitle, setDescription, setPrice, setShippingInfo, setStockQty, setPodUrl]);

  const addImage = useCallback(async () => {
    if (images.length >= MAX_IMAGES) return;
    const uris = await pickImages(MAX_IMAGES - images.length);
    if (uris.length === 0) return;
    setUploading(true);
    try {
      for (const uri of uris) {
        const url = await uploadStoreMedia(uri, "listings");
        setImages((prev) => (prev.length >= MAX_IMAGES ? prev : [...prev, url]));
      }
    } catch (e: any) {
      toastError(e, t("stores.uploadFailed"));
    } finally {
      setUploading(false);
    }
  }, [images.length, t]);

  const submit = useCallback(() => {
    if (!title.trim() || !price) {
      toastError(t("stores.titlePriceRequired"));
      return;
    }
    if (isPod && !parsePodUrl(podUrl)) {
      toastError(t("stores.podInvalidUrl"));
      return;
    }
    if (editing) {
      updateListing.mutate(
        {
          id: editing.id,
          title: title.trim(),
          description: description.trim(),
          price: Number(price),
          category,
          images,
          variants: isPod ? [] : fromDrafts(options),
          stock_quantity: stockQty ? Number(stockQty) : null,
          is_digital: isDigital,
          condition,
          shipping_info: isPod ? null : shippingInfo.trim() || null,
          external_url: isPod ? podUrl.trim() : null,
          pod_provider: isPod ? podProvider : null,
        },
        {
          onSuccess: () => {
            toastSuccess(t("stores.listingUpdated"));
            reset();
            onClose();
          },
          onError: (e: any) => toastError(e),
        },
      );
      return;
    }
    createListing.mutate(
      {
        store_id: storeId,
        title: title.trim(),
        description: description.trim(),
        price: Number(price),
        category,
        images,
        variants: isPod ? [] : fromDrafts(options),
        stock_quantity: stockQty ? Number(stockQty) : null,
        is_digital: isDigital,
        condition,
        shipping_info: isPod ? undefined : shippingInfo.trim() || undefined,
        external_url: isPod ? podUrl.trim() : null,
        pod_provider: isPod ? podProvider : null,
        status: "active",
      },
      {
        onSuccess: () => {
          reset();
          onClose();
        },
      },
    );
  }, [
    title,
    price,
    description,
    category,
    images,
    options,
    stockQty,
    isDigital,
    condition,
    shippingInfo,
    isPod,
    podUrl,
    podProvider,
    storeId,
    createListing,
    updateListing,
    editing,
    reset,
    onClose,
    t,
  ]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <KeyboardAvoidingView behavior="padding">
          <View style={[styles.sheet, glassPanel && GLASS_PANEL_CLEAR, { paddingBottom: insets.bottom + 16 }]}>
            {glassPanel ? <SheetGlass /> : null}
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{editing ? t("stores.editListing") : t("stores.newListing")}</Text>
              <Pressable
                onPress={onClose}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={t("common.close")}
              >
                <Icon name="X" size={20} color="#A1A1AA" />
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {/* Images */}
              <Text style={styles.label}>{t("stores.photos", { count: images.length, max: MAX_IMAGES })}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4, marginHorizontal: -18 }}>
                <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 18 }}>
                  {images.map((uri, i) => (
                    <View key={`${uri}-${i}`} style={styles.thumb}>
                      <Image source={storageImageSource(uri, 76)} style={StyleSheet.absoluteFill} contentFit="cover" />
                      <Pressable
                        style={styles.thumbRemove}
                        onPress={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                        hitSlop={12}
                        accessibilityRole="button"
                        accessibilityLabel={t("stores.removePhoto")}
                      >
                        <Icon name="X" size={12} color="#FFFFFF" />
                      </Pressable>
                    </View>
                  ))}
                  {images.length < MAX_IMAGES && (
                    <Pressable
                      style={styles.thumbAdd}
                      onPress={addImage}
                      disabled={uploading}
                      accessibilityRole="button"
                      accessibilityLabel={t("comments.addImage")}
                    >
                      {uploading ? (
                        <ActivityIndicator size="small" color="#A1A1AA" />
                      ) : (
                        <Icon name="ImagePlus" size={20} color="#A1A1AA" />
                      )}
                    </Pressable>
                  )}
                </View>
              </ScrollView>

              <Text style={styles.label}>{t("stores.titleLabel")}</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder={t("stores.titlePlaceholder")}
                placeholderTextColor="#8B8D90"
                style={styles.input}
              />

              <Text style={styles.label}>{t("stores.description")}</Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder={t("stores.listingDescriptionPlaceholder")}
                placeholderTextColor="#8B8D90"
                multiline
                style={[styles.input, styles.textarea]}
              />

              <Text style={styles.label}>{t("stores.priceUsd")}</Text>
              <TextInput
                value={price}
                onChangeText={(v) => setPrice(sanitizeAmountInput(v))}
                placeholder="0.00"
                placeholderTextColor="#8B8D90"
                keyboardType="decimal-pad"
                style={styles.input}
              />

              {!isPod && <ListingOptionsEditor value={options} onChange={setOptions} />}

              <Text style={styles.label}>{t("stores.category")}</Text>
              <View style={styles.chipWrap}>
                {LISTING_CATEGORIES.map((c) => (
                  <Pressable
                    key={c}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: category === c }}
                    onPress={() => setCategory(c)}
                    style={[styles.chip, category === c && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, category === c && styles.chipTextActive]}>
                      {category === c ? "✓ " : ""}{t(`stores.categories.${c}`)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>{t("stores.condition")}</Text>
              <View style={styles.chipWrap}>
                {CONDITIONS.map((c) => (
                  <Pressable
                    key={c}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: condition === c }}
                    onPress={() => setCondition(c)}
                    style={[styles.chip, condition === c && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, condition === c && styles.chipTextActive]}>
                      {condition === c ? "✓ " : ""}{t(`stores.conditions.${c}`)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>{t("stores.podToggle")}</Text>
                <Switch
                  value={isPod}
                  onValueChange={(v) => {
                    setIsPod(v);
                    if (v) {
                      setIsDigital(false);
                      setCategory("merch");
                    }
                  }}
                  trackColor={{ false: "#3F3F46", true: "#FFFFFF" }}
                  thumbColor={isPod ? "#000000" : "#A1A1AA"}
                />
              </View>

              {isPod && (
                <>
                  <Text style={styles.label}>{t("stores.podHint")}</Text>
                  <Text style={styles.label}>{t("stores.podUrlLabel")}</Text>
                  <TextInput
                    value={podUrl}
                    onChangeText={(v) => {
                      setPodUrl(v);
                      setPodProvider(detectPodProvider(v));
                    }}
                    placeholder={t("stores.podUrlPlaceholder")}
                    placeholderTextColor="#8B8D90"
                    keyboardType="url"
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={styles.input}
                  />
                  <Text style={styles.label}>{t("stores.podProviderLabel")}</Text>
                  <View style={styles.chipWrap}>
                    {POD_PROVIDERS.map((p) => (
                      <Pressable accessibilityState={{ selected: podProvider === p.value }}
                        key={p.value}
                        onPress={() => setPodProvider(p.value)}
                        style={[styles.chip, podProvider === p.value && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, podProvider === p.value && styles.chipTextActive]}>
                          {p.value === "other" ? t("stores.podOther") : p.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}

              {!isPod && (
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>{t("stores.digitalItem")}</Text>
                <Switch
                  value={isDigital}
                  onValueChange={setIsDigital}
                  trackColor={{ false: "#3F3F46", true: "#FFFFFF" }}
                  thumbColor={isDigital ? "#000000" : "#A1A1AA"}
                />
              </View>
              )}

              {!isDigital && !isPod && (
                <>
                  <Text style={styles.label}>{t("stores.stockOptional")}</Text>
                  <TextInput
                    value={stockQty}
                    onChangeText={setStockQty}
                    placeholder={t("stores.stockPlaceholder")}
                    placeholderTextColor="#8B8D90"
                    keyboardType="number-pad"
                    style={styles.input}
                  />
                  <Text style={styles.label}>{t("stores.shippingOptional")}</Text>
                  <TextInput
                    value={shippingInfo}
                    onChangeText={setShippingInfo}
                    placeholder={t("stores.shippingPlaceholder")}
                    placeholderTextColor="#8B8D90"
                    style={styles.input}
                  />
                </>
              )}
            </ScrollView>

            <Pressable
              onPress={submit}
              disabled={createListing.isPending || updateListing.isPending || uploading}
              style={[
                styles.primaryBtn,
                (createListing.isPending || updateListing.isPending || uploading) && styles.disabled,
              ]}
            >
              {createListing.isPending || updateListing.isPending ? (
                <ActivityIndicator color="#000000" />
              ) : (
                <Text style={styles.primaryBtnText}>{editing ? t("stores.saveListing") : t("stores.publishListing")}</Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

// ── Tab ─────────────────────────────────────────────────────────────────────

/** What the Shop page's + asked for. `at` makes a repeat tap a new request. */
export type StoreIntent = { kind: "store" | "product"; at: number };

function shareLink(url: string, title?: string) {
  // iOS reads `url`, Android reads `message`: send both (see ShareLinkButton).
  shareWithRef({ message: url, url, ...(title ? { title } : {}) }, { dialogTitle: title }).catch(() => {
    // Dismissing the sheet rejects on some Android targets; nothing to say.
  });
}

const MyStoreTab: React.FC<{ isAuthed: boolean; onSignIn: () => void; intent?: StoreIntent | null }> = ({
  isAuthed,
  onSignIn,
  intent,
}) => {
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const glassPanel = useDrawerGlass();
  const rowStyle = styles.row;
  const {
    data: stores = [],
    isLoading: loadingStores,
    isError: storesError,
    refetch: refetchStores,
    isRefetching: refetchingStores,
  } = useMyStores();
  const { data: listings = [] } = useMyListings();
  const sellerOrders = useMyOrders("seller");
  const buyerOrders = useMyOrders("buyer");
  const updateListing = useUpdateListing();
  const updateOrderStatus = useUpdateOrderStatus();

  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<SubTab>("listings");
  const [storeFormOpen, setStoreFormOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<Store | null>(null);
  const [storeFormGone, setStoreFormGone] = useState(false);
  const openStoreForm = useCallback((store: Store | null) => {
    setEditingStore(store);
    setStoreFormGone(false);
    setStoreFormOpen(true);
  }, []);
  const [listingFormOpen, setListingFormOpen] = useState(false);
  const [editingListing, setEditingListing] = useState<StoreListing | null>(null);
  // "Add a product" with no store yet: the store form opens first and the
  // product form follows as soon as the new store exists.
  const [productAfterStore, setProductAfterStore] = useState(false);

  const activeStore = useMemo(
    () => stores.find((s) => s.id === selectedStoreId) || stores[0] || null,
    [stores, selectedStoreId],
  );
  const storeListings = useMemo(
    () => (activeStore ? listings.filter((l) => l.store_id === activeStore.id) : listings),
    [listings, activeStore],
  );

  const handledIntent = useRef<number | null>(null);
  useEffect(() => {
    if (!intent || !isAuthed || loadingStores || handledIntent.current === intent.at) return;
    handledIntent.current = intent.at;
    if (intent.kind === "product" && stores.length > 0) {
      setEditingListing(null);
      setListingFormOpen(true);
      return;
    }
    setProductAfterStore(intent.kind === "product");
    openStoreForm(null);
  }, [intent, isAuthed, loadingStores, stores.length, openStoreForm]);

  useEffect(() => {
    if (!productAfterStore || storeFormOpen || !activeStore) return;
    // iPhone presents one sheet at a time, so wait until it says the store form
    // has gone; the longer wait is only for when it never does.
    const timer = setTimeout(() => {
      setProductAfterStore(false);
      setEditingListing(null);
      setListingFormOpen(true);
    }, storeFormGone ? 0 : Platform.OS === "ios" ? 1000 : 350);
    return () => clearTimeout(timer);
  }, [productAfterStore, storeFormOpen, storeFormGone, activeStore]);

  const archive = useCallback(
    (id: string) =>
      updateListing.mutate(
        { id, status: "archived" },
        { onSuccess: () => toastSuccess(t("stores.listingArchived")) },
      ),
    [t, updateListing],
  );
  const markSold = useCallback(
    (id: string) =>
      updateListing.mutate(
        { id, status: "sold" },
        { onSuccess: () => toastSuccess(t("stores.markedSold")) },
      ),
    [t, updateListing],
  );

  // A sheet, not an Alert: Android shows at most three Alert buttons, so the
  // fourth (and with it the way to dismiss) never appeared there.
  // The listing stays set while the sheet slides away, so its title does not
  // blank mid-animation; `menuOpen` is what shows it.
  const [menuListing, setMenuListing] = useState<StoreListing | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const pendingEdit = useRef<StoreListing | null>(null);
  const listingMenu = useCallback((l: StoreListing) => {
    setMenuListing(l);
    setMenuOpen(true);
  }, []);
  const closeListingMenu = useCallback(() => setMenuOpen(false), []);
  const openPendingEdit = useCallback(() => {
    const l = pendingEdit.current;
    pendingEdit.current = null;
    if (!l) return;
    setEditingListing(l);
    setListingFormOpen(true);
  }, []);
  const runListingAction = useCallback(
    (action: "edit" | "archive" | "sold" | "share") => {
      const l = menuListing;
      setMenuOpen(false);
      if (!l) return;
      if (action === "share") {
        // The OS share sheet can't open while this sheet is still closing on iOS.
        setTimeout(() => shareLink(ShareLinks.listing(l.store_id, l.id), l.title), 300);
        return;
      }
      if (action === "archive") return archive(l.id);
      if (action === "sold") return markSold(l.id);
      pendingEdit.current = l;
      // iOS cannot present the form until the sheet has finished dismissing.
      if (Platform.OS !== "ios") setTimeout(openPendingEdit, 220);
    },
    [archive, markSold, menuListing, openPendingEdit],
  );

  const advanceOrder = useCallback(
    (o: StoreOrder) => {
      const next = o.status === "pending" ? "shipped" : "completed";
      Alert.alert(t("stores.markOrderAs", { status: t(`stores.status.${next}`) }), undefined, [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.confirm"),
          onPress: () =>
            updateOrderStatus.mutate(
              { id: o.id, status: next },
              {
                onSuccess: () =>
                  toastSuccess(t("stores.orderMarked", { status: t(`stores.status.${next}`) })),
              },
            ),
        },
      ]);
    },
    [t, updateOrderStatus],
  );

  if (!isAuthed) {
    return (
      <PageEmpty
        icon="stores"
        title={t("stores.signInManage")}
        action={<KitButton label={t("common.signIn")} onPress={onSignIn} />}
      />
    );
  }

  if (loadingStores || (storesError && stores.length === 0 && refetchingStores)) {
    return (
      <View style={styles.center}>
        <DeHubLoader size={56} />
      </View>
    );
  }

  // A failed read is not "no store": showing the setup flow here invites a
  // seller to open a duplicate. Cached stores still win over a failed refresh.
  if (storesError && stores.length === 0) {
    return (
      <PageEmpty
        icon="stores"
        title={t("common.failedToLoad")}
        action={<KitButton label={t("common.retry")} onPress={() => refetchStores()} />}
      />
    );
  }

  // The two forms are built the first time each is opened, not with the tab.
  // They sit in the same place with and without a store: creating the first one
  // swaps the page under the closing form, and a form that was replaced there
  // came back as a second sheet over the one still closing.
  const forms = (
    <>
      <WhenOpened open={storeFormOpen}>
        {() => (
          <StoreForm
            visible={storeFormOpen}
            existing={editingStore}
            onDismiss={() => setStoreFormGone(true)}
            onCreated={id => { setSelectedStoreId(id); setSubTab("listings"); }}
            onClose={() => {
              setStoreFormOpen(false);
              setEditingStore(null);
            }}
          />
        )}
      </WhenOpened>
      {!!activeStore && (
        <WhenOpened open={listingFormOpen}>
          {() => (
            <ListingForm
              visible={listingFormOpen}
              storeId={activeStore.id}
              editing={editingListing}
              onClose={() => {
                setListingFormOpen(false);
                setEditingListing(null);
              }}
            />
          )}
        </WhenOpened>
      )}
    </>
  );

  // No store yet — web drops straight into the setup flow.
  if (stores.length === 0) {
    return (
      <View style={{ flex: 1 }}>
        <ShowEmpty
          object="gift"
          title={t("stores.openYourStore")}
          body={t("stores.openStoreDescription")}
          action={<ShowHeroButton label={t("stores.createStore")} onPress={() => openStoreForm(null)} />}
        />
        {forms}
      </View>
    );
  }

  const TABS: { key: SubTab; label: string; count: number }[] = [
    { key: "listings", label: t("stores.listings"), count: storeListings.length },
    { key: "orders", label: t("stores.orders"), count: sellerOrders.data?.length ?? 0 },
    { key: "purchases", label: t("stores.purchases"), count: buyerOrders.data?.length ?? 0 },
  ];

  const orders = subTab === "orders" ? sellerOrders.data ?? [] : buyerOrders.data ?? [];

  return (
    <View style={{ flex: 1 }}>
    <ScrollView
      contentContainerStyle={{ paddingBottom: 28 }}
      showsVerticalScrollIndicator={false}
    >
      <View style={{ paddingHorizontal: 16, paddingTop: 4 }}>
        <GlowTabs
          value={subTab}
          onChange={setSubTab}
          tabs={TABS.map((tab) => ({ id: tab.key, label: tab.count ? `${tab.label} ${formatCount(tab.count)}` : tab.label }))}
        />
      </View>
      <View style={{ padding: 16, paddingTop: 6 }}>
      {/* Store header */}
      <View className="dark-surface" style={[styles.storeHeader, { backgroundColor: "#0b0b0d" }]}>
        {activeStore?.banner_url ? (
          <Image
            source={storageImageSource(activeStore.banner_url, windowWidth)}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
        ) : (
          <EntityCover kind="store" source={{ id: activeStore?.id, title: activeStore?.name }} variant="scene" style={StyleSheet.absoluteFill} />
        )}
        {/* Keeps the text readable over a photo; the drawn banner is dark already. */}
        <View style={[styles.storeHeaderScrim, !activeStore?.banner_url && { backgroundColor: "rgba(0,0,0,0.3)" }]} />
        <View style={styles.storeHeaderRow}>
          <Avatar
            uri={storageImage(activeStore?.avatar_url, 48)}
            size={48}
            name={activeStore?.name || t("stores.store")}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.storeName} numberOfLines={1}>
              {activeStore?.name}
            </Text>
            <Text style={styles.storeMeta} numberOfLines={1}>
              {t("stores.listingCount", { count: storeListings.length })}
            </Text>
          </View>
          {!!activeStore && (
            <Pressable
              onPress={() => shareLink(ShareLinks.store(activeStore.id), activeStore.name || undefined)}
              hitSlop={8}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel={t("stores.shareStore")}
            >
              <Icon name="Share2" size={16} color="#FFFFFF" />
            </Pressable>
          )}
          <Pressable
            onPress={() => openStoreForm(activeStore)}
            hitSlop={8}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel={t("stores.editStore")}
          >
            <Icon name="Settings" size={16} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {/* Store switcher when there's more than one */}
      {stores.length > 1 && (
        <View style={{ marginTop: 10 }}>
          <ChipRow>
            {stores.map((s) => (
              <MarketChip key={s.id} label={s.name} on={activeStore?.id === s.id} onPress={() => setSelectedStoreId(s.id)} />
            ))}
          </ChipRow>
        </View>
      )}

      {/* Actions */}
      <View style={styles.actionRow}>
        <KitButton
          label={t("stores.newListing")}
          onPress={() => {
            setEditingListing(null);
            setListingFormOpen(true);
          }}
          style={{ flex: 1 }}
        />
        <KitButton
          variant="quiet"
          label={t("stores.newStore")}
          onPress={() => openStoreForm(null)}
        />
      </View>
      </View>

      <PagePanel flush>

      {subTab === "listings" && activeStore && (
        <View style={styles.importBox}>
          <PrintShopEntry
            key={`print-${activeStore.id}`}
            storeId={activeStore.id}
            listings={storeListings.filter((l) => l.status !== "deleted")}
          />
          <StoreImport key={activeStore.id} store={activeStore} listings={storeListings} />
        </View>
      )}
      {subTab === "listings" ? (
        storeListings.length === 0 ? (
          <ShowEmpty small object="gift" title={t("stores.noListingsYet")} />
        ) : (
          storeListings.map((l) => {
            const imgs = Array.isArray(l.images) ? l.images : [];
            return (
              <View key={l.id} style={rowStyle}>
                <View style={styles.rowThumb}>
                  {imgs[0] ? (
                    <Image source={storageImageSource(imgs[0], 44)} style={StyleSheet.absoluteFill} contentFit="cover" />
                  ) : (
                    <Icon name="Package" size={16} color="#3F3F46" />
                  )}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {l.title}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {money(l.price)} · {t(`stores.status.${l.status}`, { defaultValue: l.status })}
                  </Text>
                </View>
                <Pressable
                  onPress={() => listingMenu(l)}
                  hitSlop={14}
                  accessibilityRole="button"
                  accessibilityLabel={t("stores.listingOptions")}
                >
                  <Icon name="EllipsisVertical" size={16} color="#A1A1AA" />
                </Pressable>
              </View>
            );
          })
        )
      ) : orders.length === 0 ? (
        <ShowEmpty small object={subTab === "orders" ? "coin-bag" : "card"} title={subTab === "orders" ? t("stores.noOrdersYet") : t("stores.noPurchasesYet")} />
      ) : (
        orders.map((o, index) => {
          const imgs = o.store_listings?.images;
          const img = Array.isArray(imgs) && imgs.length > 0 ? imgs[0] : null;
          const canAdvance = subTab === "orders" && o.status !== "completed";
          return (
            <Pressable
              key={o.id}
              style={[rowStyle, index === 0 && { borderTopWidth: 0 }]}
              onPress={canAdvance ? () => advanceOrder(o) : undefined}
              disabled={!canAdvance}
            >
              <View style={styles.rowThumb}>
                {img ? (
                  <Image source={storageImageSource(img, 44)} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : (
                  <Icon name="Package" size={16} color="#3F3F46" />
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {o.store_listings?.title ?? t("stores.listingRemoved")}
                </Text>
                <Text style={styles.rowMeta}>
                  {money(o.amount)} · {t(`stores.status.${o.status}`, { defaultValue: o.status })}
                </Text>
              </View>
              {canAdvance && <Icon name="ChevronRight" size={16} color="#52525B" />}
            </Pressable>
          );
        })
      )}
      </PagePanel>

      <Modal
        visible={menuOpen}
        animationType="slide"
        transparent
        onRequestClose={closeListingMenu}
        onDismiss={openPendingEdit}
      >
        <View style={styles.backdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closeListingMenu}
            accessibilityLabel={t("common.close")}
          />
          <View style={[styles.sheet, glassPanel && GLASS_PANEL_CLEAR, { paddingBottom: insets.bottom + 8 }]}>
            {glassPanel ? <SheetGlass /> : null}
            <Text style={styles.menuTitle} numberOfLines={2}>
              {menuListing?.title}
            </Text>
            {(
              [
                { action: "edit", icon: "Pencil", label: t("stores.edit") },
                { action: "share", icon: "Share2", label: t("stores.shareItem") },
                { action: "archive", icon: "Archive", label: t("stores.archive") },
                { action: "sold", icon: "CircleCheck", label: t("stores.markSold") },
              ] as const
            ).filter((item) => item.action !== "share" || menuListing?.status === "active").map((item) => (
              <Pressable
                key={item.action}
                style={styles.menuRow}
                onPress={() => runListingAction(item.action)}
                accessibilityRole="button"
              >
                <Icon name={item.icon} size={17} color="#D4D4D8" />
                <Text style={styles.menuText}>{item.label}</Text>
              </Pressable>
            ))}
            <Pressable style={[styles.menuRow, styles.menuCancel]} onPress={closeListingMenu} accessibilityRole="button">
              <Text style={[styles.menuText, styles.menuCancelText]}>{t("common.cancel")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
    {forms}
    </View>
  );
};

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center", paddingVertical: 60 },
  dim: { color: "#A1A1AA", fontSize: 13, textAlign: "center", marginTop: 6 },
  emptyTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "700", marginTop: 12 },

  storeHeader: {
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  storeHeaderScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.65)" },
  storeHeaderRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  storeName: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  storeMeta: { color: "#A1A1AA", fontSize: 11.5, marginTop: 2 },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },

  actionRow: { flexDirection: "row", gap: 8, marginTop: 12 },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.08)",
  },
  importBox: { paddingHorizontal: 14 },
  rowThumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#0A0A0A",
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "600" },
  rowMeta: { color: "#A1A1AA", fontSize: 12, marginTop: 3, textTransform: "capitalize" },

  menuTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700", marginBottom: 6 },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13 },
  menuText: { color: "#FFFFFF", fontSize: 15, fontWeight: "500" },
  menuCancel: {
    justifyContent: "center",
    marginTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.10)",
  },
  menuCancelText: { color: "#A1A1AA" },

  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: SHEET_GLASS_FILL,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: SHEET_GLASS_BORDER,
    paddingHorizontal: 18,
    paddingTop: 16,
    maxHeight: "90%",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sheetTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "700" },

  bannerPick: {
    width: "100%",
    height: 96,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.05)",
    marginBottom: 10,
  },
  avatarPick: {
    width: 64,
    height: 64,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.05)",
    marginBottom: 6,
  },
  pickOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  pickText: { color: "#FFFFFF", fontSize: 11, fontWeight: "600" },

  label: { color: "#A1A1AA", fontSize: 12, fontWeight: "600", marginTop: 12, marginBottom: 6 },
  input: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#FFFFFF",
    fontSize: 14,
  },
  textarea: { minHeight: 84, textAlignVertical: "top" },

  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  chipActive: { backgroundColor: "#FFFFFF", borderColor: "#FFFFFF" },
  chipText: { color: "#A1A1AA", fontSize: 12, fontWeight: "600", textTransform: "capitalize" },
  chipTextActive: { color: "#000000" },

  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 16,
  },
  switchLabel: { color: "#E4E4E7", fontSize: 13.5, fontWeight: "600" },

  thumb: {
    width: 76,
    height: 76,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#0A0A0A",
  },
  thumbRemove: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.70)",
    alignItems: "center",
    justifyContent: "center",
  },
  thumbAdd: {
    width: 76,
    height: 76,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.20)",
    alignItems: "center",
    justifyContent: "center",
  },

  primaryBtn: {
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    paddingVertical: 13,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 14,
  },
  primaryBtnText: { color: "#000000", fontSize: 14, fontWeight: "700" },
  secondaryBtn: {
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    paddingVertical: 13,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 14,
  },
  secondaryBtnText: { color: "#E4E4E7", fontSize: 14, fontWeight: "600" },
  disabled: { opacity: 0.4 },
});

export default MyStoreTab;
