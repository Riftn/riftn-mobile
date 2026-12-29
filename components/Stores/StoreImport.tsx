import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../context/ThemeContext';
import { View, Text, TextInput, Pressable } from 'react-native';
import { useState } from 'react';
import { readProducts } from '../../libs/store-csv';
import { useStoreImport } from '../../hooks/useStores';
import { errorLine } from '../../libs/friendly-error';

export function StoreImport({ store, listings }: {
  store: { id: string; name: string; wallet_address: string };
  listings: { title: string }[];
}) {
  const { colors } = useAppTheme();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [csv, setCsv] = useState('');
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<ReturnType<typeof readProducts>>([]);
  const importer = useStoreImport();
  const change = (value: string) => {
    setCsv(value);
    setPreview([]);
    setMessage('');
  };
  const review = () => {
    try {
      const products = readProducts(csv);
      const existing = new Set(listings.map(row => row.title.trim().toLowerCase()));
      const duplicate = products.find(product => existing.has(product.title.toLowerCase()));
      if (duplicate) throw new Error('Already listed in this store — ' + duplicate.title);
      setPreview(products);
      setMessage('');
    } catch (error) {
      setMessage(errorLine(error));
    }
  };
  const publish = () => {
    if (!preview.length || importer.isPending) return;
    importer.mutate({ store, csv }, {
      onSuccess: count => {
        change('');
        setMessage('Published ' + count + ' products in ' + store.name + '.');
      },
      onError: error => setMessage(errorLine(error)),
    });
  };
  const help = 'New physical products only. Use USD prices. Leave stock blank for unlimited availability. Up to 100 rows.';
  const template = 'title,price,stock,description\nT-shirt,25.00,10,Blue cotton shirt';
  const action = preview.length ? 'Publish ' + preview.length + ' in ' + store.name : 'Review products';
  return (
    <View className="py-2 gap-2">
      <Pressable accessibilityRole="button" onPress={() => setOpen(!open)} disabled={importer.isPending}>
        <Text style={{ color: colors.foreground }} className="font-semibold py-2">{open ? 'Close import' : 'Import products (CSV)'}</Text>
      </Pressable>
      {open && <>
        <Text style={{ color: colors.foreground }}>{help}</Text>
        <TextInput accessibilityLabel={`${t('common.paste')} CSV · ${store.name}`} multiline value={csv} onChangeText={change}
          autoCorrect={false} autoCapitalize="none" editable={!importer.isPending}
          placeholder={template} placeholderTextColor={colors.foreground} style={{ height: 110, textAlignVertical: "top", color: colors.foreground, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderRadius: 12, padding: 12 }} />
        {preview.map(row => <Text key={row.title} style={{ color: colors.foreground }}>{row.title} · ${row.price.toFixed(2)} · {row.stock_quantity ?? '∞'}</Text>)}
        {!!message && <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground }}>{message}</Text>}
        <Pressable accessibilityRole="button" onPress={preview.length ? publish : review} disabled={!csv || importer.isPending}>
          <Text style={{ color: colors.foreground }} className="font-semibold py-3">{importer.isPending ? 'Publishing…' : action}</Text>
        </Pressable>
      </>}
    </View>
  );
}
