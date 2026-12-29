import { useSurfaceDraft, draftIdentity } from '../../hooks/useSurfaceDraft';
import React, { useState, useCallback, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
} from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import { KitButton } from "../page/PageKit";
import { ButtonLoader } from "../DeHubLoader";
import { SheetScrollView } from "../ui/DraggableSheet";
import Icon from "../ui/Icon";
import {
  createPlan,
  updatePlan,
  confirmPlanPublished,
  normaliseDuration,
  planPrice,
  primaryPlanChain,
  type SubscriptionPlan,
} from "../../services/subscription.service";
import { toastError, toastSuccess } from "../../libs/toast";
import { ChainId } from "../../config/constants";
import {
  DHB_PRELISTING_USD,
  dhbForUsd,
  formatDhbPayment,
  subscriptionPaymentToken,
} from "../../libs/subscription-pricing";
import { sanitizeAmountInput } from "../../libs/amount-input";
import { storefrontSheet } from "../common/StorefrontGate";
import { useOpenedOnce } from "../ui/WhenOpened";

interface PlanFormSheetProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: (plan: SubscriptionPlan) => void;
  /** Called only after a newly created plan is on sale. */
  onPublished?: () => void;
  /** If provided, we're editing an existing plan */
  editPlan?: SubscriptionPlan | null;
}

/**
 * Whole months, and **lifetime is 0**. The server refuses anything outside
 * 0 to 12.
 */
const DURATION_OPTIONS = [
  { labelKey: "subscriptions.durations.oneMonth", months: 1 },
  { labelKey: "subscriptions.durations.threeMonths", months: 3 },
  { labelKey: "subscriptions.durations.sixMonths", months: 6 },
  { labelKey: "subscriptions.durations.oneYear", months: 12 },
  { labelKey: "subscriptions.durations.lifetime", months: 0 },
];

const PlanFormSheet: React.FC<PlanFormSheetProps> = ({
  visible,
  onClose,
  onSuccess,
  onPublished,
  editPlan,
}) => {
  const { t } = useTranslation();
  const isEditing = !!editPlan;

  const [name, setName] = useSurfaceDraft("components/Subscription/PlanFormSheet.tsx:name", "", draftIdentity(editPlan) ?? "new");
  const [description, setDescription] = useSurfaceDraft("components/Subscription/PlanFormSheet.tsx:description", "", draftIdentity(editPlan) ?? "new");
  const [price, setPrice] = useSurfaceDraft("components/Subscription/PlanFormSheet.tsx:price", "", draftIdentity(editPlan) ?? "new");
  const [duration, setDuration] = useState(1);
  const [benefitInput, setBenefitInput] = useSurfaceDraft("components/Subscription/PlanFormSheet.tsx:benefitInput", "", draftIdentity(editPlan) ?? "new");
  const [benefits, setBenefits] = useSurfaceDraft<string[]>("subscription:benefits", [], draftIdentity(editPlan) ?? "new");
  const [saving, setSaving] = useState(false);

  const existingChain = editPlan ? primaryPlanChain(editPlan) : undefined;
  const priceCurrency = (
    existingChain?.currency || editPlan?.currency || (isEditing ? "DHB" : "USDT")
  ).toUpperCase();
  const existingIsUsdPriced = !isEditing || ["USD", "USDT", "USDC"].includes(priceCurrency);
  const originalPrice = editPlan ? (planPrice(editPlan) || 0) : 0;
  const originalDollarPrice = existingIsUsdPriced
    ? originalPrice
    : originalPrice * DHB_PRELISTING_USD;
  const dhbEstimate = dhbForUsd(Number(price), DHB_PRELISTING_USD);

  // Populate fields when editing
  useEffect(() => {
    if (editPlan) {
      setName.initialize(editPlan.name || "");
      setDescription.initialize(editPlan.description || "");
      setPrice.initialize(originalDollarPrice > 0 ? String(originalDollarPrice) : "");
      // Legacy 999 lifetime plans fold onto 0 so the preset lights up.
      setDuration(normaliseDuration(editPlan.duration) ?? 1);
      setBenefits.initialize(editPlan.benefits || []);
    } else {
      setName.initialize("");
      setDescription.initialize("");
      setPrice.initialize("");
      setDuration(1);
      setBenefits.initialize([]);
    }
    setBenefitInput.initialize("");
  }, [editPlan, visible, originalDollarPrice, setBenefitInput, setDescription, setName, setPrice, setBenefits]);

  const addBenefit = useCallback(() => {
    const trimmed = benefitInput.trim();
    if (!trimmed) return;
    setBenefits(prev => [...prev, trimmed]);
    setBenefitInput.complete(benefitInput, "");
  }, [benefitInput, setBenefitInput, setBenefits]);

  const removeBenefit = useCallback((idx: number) => {
    setBenefits(prev => prev.filter((_, i) => i !== idx));
  }, [setBenefits]);

  const handleSave = useCallback(async () => {
    if (!name.trim()) {
      toastError(null, t("subscriptions.planNameRequired"));
      return;
    }
    const parsedPrice = parseFloat(price);
    if (isNaN(parsedPrice) || parsedPrice <= 0) {
      toastError(null, t("subscriptions.enterValidPrice"));
      return;
    }

    // Every plan is stored in dollars under one entry and paid in Tokens.
    const targetChain = existingChain?.chainId ?? ChainId.BASE_MAINNET;
    const paymentToken = subscriptionPaymentToken(targetChain);
    if (!paymentToken) return;

    setSaving(true);
    try {
      let result: SubscriptionPlan | undefined;
      if (isEditing && editPlan) {
        const planId = editPlan.id || editPlan._id || "";
        const migratePricing = !existingIsUsdPriced || parsedPrice !== originalDollarPrice;
        result = await updatePlan(planId, {
          name: name.trim(),
          description: description.trim() || undefined,
          duration,
          benefits,
          ...(migratePricing
            ? {
                chains: [{
                  chainId: targetChain,
                  token: paymentToken.address,
                  price: parsedPrice,
                  currency: paymentToken.symbol,
                  decimals: paymentToken.decimals,
                }],
              }
            : {}),
        });
        toastSuccess(t("subscriptions.planUpdated"));
      } else {
        result = await createPlan({
          name: name.trim(),
          description: description.trim() || undefined,
          duration,
          tier: 1,
          benefits,
          chains: [{
            chainId: targetChain,
            token: paymentToken.address,
            price: parsedPrice,
            currency: paymentToken.symbol,
            decimals: paymentToken.decimals,
          }],
        });

        const planId = result?.id || result?._id;
        if (!planId) throw new Error(t("copy.801658c8e591", { defaultValue: "The plan was not created. Try again" }));

        // The plan is saved by now. If this half fails it waits as a draft
        // with its own Publish button, and creating it again would be refused.
        const published = await confirmPlanPublished(String(planId), targetChain).then(() => true, () => false);
        toastSuccess(t(published ? "subscriptions.planPublished" : "subscriptions.draftNoticeOwner"));
        if (published) onPublished?.();
      }
      if (result) {
        setName.complete(name, name); setDescription.complete(description, description);
        setPrice.complete(price, price); setBenefits.complete(benefits, benefits); setBenefitInput.clear();
        onSuccess(result);
      }
      onClose();
    } catch (e) {
      toastError(e, t(isEditing ? "copy.eabb5c136be4" : "copy.801658c8e591"));
    } finally {
      setSaving(false);
    }
  }, [name, description, price, duration, benefits, isEditing, editPlan, existingIsUsdPriced, originalDollarPrice, existingChain?.chainId, onSuccess, onPublished, onClose, t, setBenefitInput, setBenefits, setDescription, setName, setPrice]);

  return (
    <GlassModal
      visible={visible}
      onClose={onClose}
      presentation="bottom" dragFromContent
      maxHeight="90%"
      panelHeight="90%"
      blurIntensity={30}
    >
      <View style={{ flex: 1 }}>
        <View className="flex-row items-center justify-between px-5 pt-4 pb-1">
          <Text className="text-white font-bold text-lg">
            {isEditing ? t("subscriptions.editPlan") : t("subscriptions.createPlanTitle")}
          </Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} activeOpacity={0.7} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <Icon name="X" size={20} color="#A1A1AA" />
          </TouchableOpacity>
        </View>

        <SheetScrollView
          contentContainerStyle={{ padding: 20, gap: 16 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Name */}
          <View>
            <Text className="text-theme-neutrals-400 text-xs font-medium mb-1.5">{t("subscriptions.planNameLabel")}</Text>
            <TextInput
              className="border border-white/10 bg-white/5 text-white text-sm px-4 py-3 rounded-[12px]"
              placeholderTextColor="#8B8D90"
              placeholder={t("subscriptions.planNamePlaceholder")}
              value={name}
              onChangeText={setName}
              maxLength={50}
            />
          </View>

          {/* Description */}
          <View>
            <Text className="text-theme-neutrals-400 text-xs font-medium mb-1.5">{t("stores.description")}</Text>
            <TextInput
              className="border border-white/10 bg-white/5 text-white text-sm px-4 py-3 rounded-[12px]"
              placeholderTextColor="#8B8D90"
              placeholder={t("subscriptions.descriptionPlaceholder")}
              value={description}
              onChangeText={setDescription}
              multiline
              numberOfLines={3}
              style={{ textAlignVertical: "top", minHeight: 80 }}
              maxLength={300}
            />
          </View>

          {/* Price */}
          <View>
            <Text className="text-theme-neutrals-400 text-xs font-medium mb-1.5">
              {t("subscriptions.priceLabel")}
            </Text>
            <View className="relative">
              <TextInput
                className="border border-white/10 bg-white/5 text-white text-sm pl-4 pr-40 py-3 rounded-[12px]"
                placeholderTextColor="#8B8D90"
                placeholder="0.00"
                value={price}
                onChangeText={(v) => setPrice(sanitizeAmountInput(v, 2))}
                keyboardType="decimal-pad"
              />
              <View pointerEvents="none" className="absolute right-3 inset-y-0 justify-center">
                <Text className="text-theme-neutrals-400 text-xs">
                  {price ? formatDhbPayment(dhbEstimate) : t("subscriptions.tokensUnit")}
                </Text>
              </View>
            </View>
            <Text className="text-theme-neutrals-400 text-xs mt-1.5">
              {t("subscriptions.creatorEarnsDirect")}
            </Text>
            {!existingIsUsdPriced && (
              <Text className="text-theme-neutrals-400 text-xs mt-1.5">
                {t("subscriptions.legacyMigrationNote")}
              </Text>
            )}
          </View>

          {/* Duration */}
          <View>
            <Text className="text-theme-neutrals-400 text-xs font-medium mb-1.5">{t("filters.duration")}</Text>
            <View className="flex-row flex-wrap gap-2">
              {DURATION_OPTIONS.map(opt => (
                <TouchableOpacity accessibilityState={{ selected: duration === opt.months }}
                  key={opt.months}
                  onPress={() => setDuration(opt.months)}
                  activeOpacity={0.7}
                  className={`px-4 py-2 rounded-lg border ${
                    duration === opt.months
                      ? "bg-white border-white"
                      : "bg-theme-neutrals-800 border-theme-neutrals-700"
                  }`}
                >
                  <Text className={`text-sm font-semibold ${duration === opt.months ? "text-black" : "text-theme-neutrals-400"}`}>
                    {t(opt.labelKey)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Benefits */}
          <View>
            <Text className="text-theme-neutrals-400 text-xs font-medium mb-1.5">{t("subscriptions.benefits")}</Text>
            <View className="flex-row gap-2 mb-2">
              <TextInput
                className="flex-1 border border-white/10 bg-white/5 text-white text-sm px-4 py-3 rounded-[12px]"
                placeholderTextColor="#8B8D90"
                placeholder={t("subscriptions.benefitPlaceholder")}
                value={benefitInput}
                onChangeText={setBenefitInput}
                onSubmitEditing={addBenefit}
                returnKeyType="done"
                maxLength={100}
              />
              <TouchableOpacity
                onPress={addBenefit}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={t("subscriptions.benefitPlaceholder")}
                className="w-12 border border-white/10 bg-white/5 rounded-[12px] items-center justify-center"
              >
                <Icon name="Plus" size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
            {benefits.map((b, idx) => (
              <View key={idx} className="flex-row items-center py-2">
                <Icon name="Check" size={14} color="#D4D4D8" />
                <Text className="flex-1 text-white text-sm ml-2">{b}</Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.remove")} onPress={() => removeBenefit(idx)} activeOpacity={0.7} hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}>
                  <Icon name="X" size={14} color="#A1A1AA" />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </SheetScrollView>

        <View className="px-5 pb-6 pt-2">
          <KitButton
            label={isEditing ? t("common.saveChanges") : t("subscriptions.createAndPublish")}
            onPress={handleSave}
            disabled={saving}
            icon={saving ? <ButtonLoader /> : undefined}
          />
        </View>
      </View>
    </GlassModal>
  );
};

const GatedPlanFormSheet = storefrontSheet(PlanFormSheet, (p) => ({ visible: p.visible, onClose: p.onClose, path: "/app/command-centre" }));

// Held back until it is first opened. The composer and the plans page keep it
// mounted closed, where it still read five saved drafts while that page was
// opening, and ran on every render.
const PlanFormSheetWhenOpened: React.FC<PlanFormSheetProps> = (props) =>
  useOpenedOnce(props.visible) ? <GatedPlanFormSheet {...props} /> : null;

export default PlanFormSheetWhenOpened;
