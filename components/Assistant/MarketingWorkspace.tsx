import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import type { GenerationDraft } from '../../libs/editor/generationDraft';
import { EMPTY_MARKETING_BRIEF, MARKETING_FIELDS, MARKETING_FORMATS, marketingFieldLimit, marketingGenerationDraft, normalizeMarketingBrief, type MarketingBrief, type MarketingField } from '../../libs/marketingBrief';
import { MarketingProductImport } from './MarketingProductImport';
import { CampaignPlanPanel } from './CampaignPlanPanel';
import { KitButton, ScenePane } from '../page/PageKit';
import { useThemePanelMaterial } from '../ui/ThemePanel';

const REQUIRED: MarketingField[] = ['product', 'description'];

export function MarketingWorkspace({ onPrepare }: { onPrepare: (draft: GenerationDraft) => void }) {
  const { t } = useTranslation();
  const fieldFill = useThemePanelMaterial();
  const [saved, setSaved] = useSurfaceDraft<MarketingBrief>('creator.marketingBrief.v1', EMPTY_MARKETING_BRIEF, 'campaign');
  const [showMore, setShowMore] = useState(false);
  const [preview, setPreview] = useState(false);
  const brief = normalizeMarketingBrief(saved);
  const ready = Boolean(brief.product.trim() && brief.description.trim());
  const update = (field: MarketingField, value: string) => { setSaved({ ...brief, [field]: value }); setPreview(false); };
  const field = (item: MarketingField) => <View key={item} className="mt-4">
    <Text nativeID={`marketing-${item}`} className="mb-1.5 text-[13px] font-medium text-theme-neutrals-100">{t(`creator.marketing.fields.${item}`)}</Text>
    <TextInput accessibilityLabel={t(`creator.marketing.fields.${item}`)} accessibilityLabelledBy={`marketing-${item}`} value={brief[item]} onChangeText={(value) => update(item, value)} multiline maxLength={marketingFieldLimit(item)}
      textAlignVertical="top" style={fieldFill} className="min-h-[64px] rounded-xl border border-theme-neutrals-700 p-3 text-[15px] text-theme-neutrals-100" />
  </View>;
  return <ScenePane><View className="px-4 pb-6 pt-3">
    <Text accessibilityRole="header" className="text-[18px] font-bold text-theme-neutrals-100">{t('creator.marketing.title')}</Text>
    <Text className="mt-1 text-[13px] leading-[18px] text-theme-neutrals-400">{t('creator.marketing.intro')}</Text>
      <Text className="mt-2 text-xs text-theme-neutrals-400">{t('creator.marketing.saved')}</Text>
      <MarketingProductImport onUse={(product, sourceUrl) => { setSaved(normalizeMarketingBrief({ ...brief, product: product.name, description: product.description, brand: product.brand || brief.brand, sourceUrl })); setPreview(false); }} />
    {brief.sourceUrl ? <Text selectable className="mt-3 text-xs text-theme-neutrals-400">{t('creator.marketing.import.source')}: {brief.sourceUrl}</Text> : null}
    {REQUIRED.map(field)}
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: showMore }} onPress={() => setShowMore(!showMore)} className="mt-3 min-h-11 flex-row items-center gap-1.5">
      <Text className="text-[14px] font-semibold text-theme-neutrals-100">{t('features.promptDetails')}</Text>
      <Ionicons name={showMore ? 'chevron-up' : 'chevron-down'} size={16} color="#D4D4D8" />
    </Pressable>
    {showMore && MARKETING_FIELDS.filter((item) => !REQUIRED.includes(item)).map(field)}
    <View className="mt-4 flex-row flex-wrap gap-3">
      <KitButton disabled={!ready} onPress={() => setPreview(true)} label={t('creator.marketing.preview')} />
      <KitButton variant="quiet" onPress={() => { setSaved(EMPTY_MARKETING_BRIEF); setSaved.clear(); setPreview(false); }} label={t('creator.marketing.clear')} />
    </View>
    {!ready && <Text className="mt-3 text-xs text-theme-neutrals-400">{t('creator.marketing.required')}</Text>}
    {preview && ready && <View className="mt-5" accessibilityLiveRegion="polite">
      <Text className="font-semibold text-theme-neutrals-100">{t('creator.marketing.variants')}</Text>
      <Text className="mt-1 text-xs text-theme-neutrals-400">{t('creator.marketing.reviewHint')}</Text>
      {MARKETING_FORMATS.map((format) => <View key={format.id} style={fieldFill} className="mt-3 rounded-xl border border-theme-neutrals-700 p-4">
        <Text className="font-semibold text-theme-neutrals-100">{t(`creator.marketing.formats.${format.id}`)}</Text>
        <Text className="text-xs text-theme-neutrals-400">{format.aspect}</Text>
        <Text className="mt-3 text-sm font-medium text-theme-neutrals-100">{brief.headline.trim() || brief.product.trim()}</Text>
        {brief.benefit.trim() ? <Text className="mt-1 text-xs text-theme-neutrals-300">{brief.benefit.trim()}</Text> : null}
        {brief.cta.trim() ? <Text className="mt-2 text-xs font-semibold text-theme-neutrals-100">{brief.cta.trim()}</Text> : null}
        <KitButton style={{ marginTop: 16 }} variant="quiet" onPress={() => { const draft = marketingGenerationDraft(brief, format.id); if (draft) onPrepare(draft); }} label={t('creator.marketing.open')} />
      </View>)}
    </View>}
    <CampaignPlanPanel brief={brief} onPrepare={onPrepare} />
  </View></ScenePane>;
}
