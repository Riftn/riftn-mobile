import React from 'react';
import { Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useUser } from '../../context/AuthContext';
import { KitButton } from '../page/PageKit';
import { useThemePanelMaterial } from '../ui/ThemePanel';
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import { dehubAuthHeaders } from '../../services/ai.service';
import { useProductImporter, type ImportedProduct } from '../../libs/marketingProductImport';

export function MarketingProductImport({ onUse }: { onUse: (product: ImportedProduct, sourceUrl: string) => void }) {
  const { t } = useTranslation();
  const fieldFill = useThemePanelMaterial();
  const user = useUser();
  const owner = user?.walletAddress || user?.address || null;
  const [url, setUrl] = useSurfaceDraft('creator.marketingProductUrl.v1', '', 'campaign');
  const importer = useProductImporter(owner, async () => (await dehubAuthHeaders(owner))['x-dehub-token'] || '');
  return <View className="mt-4">
    <Text className="text-[13px] font-medium text-theme-neutrals-100">{t('creator.marketing.import.url')}</Text>
    <TextInput accessibilityLabel={t('creator.marketing.import.url')} keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={4096} value={url} onChangeText={setUrl} style={fieldFill} className="mb-3 mt-1.5 rounded-xl border border-theme-neutrals-700 p-3 text-[15px] text-theme-neutrals-100" />
    <KitButton style={{ alignSelf: 'flex-start' }} variant="quiet" disabled={!url.trim() || importer.loading} onPress={() => void importer.run(url)} label={t(importer.loading ? 'creator.marketing.import.loading' : 'creator.marketing.import.action')} />
    <Text className="mt-2 text-xs text-theme-neutrals-400">{t('creator.marketing.import.hint')}</Text>
    {importer.issue && <Text accessibilityRole="alert" className="mt-3 text-sm text-theme-neutrals-100">{t(`creator.marketing.import.errors.${importer.issue}`)}</Text>}
    {importer.result && <View className="mt-4" accessibilityLiveRegion="polite">
      <Text selectable className="text-xs text-theme-neutrals-400">{t('creator.marketing.import.source')}: {importer.result.finalUrl}</Text>
      <Text className="mt-1 text-xs text-theme-neutrals-400">{t('creator.marketing.import.review')}</Text>
      {importer.result.products.map((product, index) => <View key={index} style={fieldFill} className="mt-3 rounded-xl border border-theme-neutrals-700 p-3">
        <Text className="font-semibold text-theme-neutrals-100">{product.name}</Text>
        <Text className="mt-1 text-sm text-theme-neutrals-300">{product.description}</Text>
        {product.brand ? <Text className="mt-1 text-xs text-theme-neutrals-400">{product.brand}</Text> : null}
        <KitButton style={{ marginTop: 12 }} variant="quiet" onPress={() => onUse(product, importer.result!.finalUrl)} label={t('creator.marketing.import.use')} />
      </View>)}
    </View>}
  </View>;
}
