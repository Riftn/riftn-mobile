import React from 'react';
import { Globe, Check, Search } from 'lucide-react-native';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BuyIcon } from './BuyShortcuts';
import { fiatShortcuts } from './buyMethods';
import { currencyChoices } from './packRates';
import type { usePackRates } from './usePackRates';

const active = '#f4d49c';
export function PackCurrency({ rates }: { rates: ReturnType<typeof usePackRates> }) {
  const { t, i18n } = useTranslation();
  const { currency, search, change, setSearch } = rates;
  const open = search !== null;
  const custom = !fiatShortcuts.some(code => code === currency);
  const results = open ? currencyChoices(search, i18n.language) : [];
  return <View>
    <View className="flex-row rounded-2xl bg-white/5 p-1">
      {([...fiatShortcuts, 'other'] as const).map(code => {
        const all = code === 'other';
        const selected = all ? custom : code === currency;
        return <Pressable key={code} accessibilityRole="button" accessibilityState={{ selected, expanded: all ? open : undefined }}
          accessibilityLabel={all ? t('packPay.currencies') : code}
          onPress={() => all ? setSearch(open ? null : '') : change(code)}
          style={({ pressed }) => ({ flex: 1, minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
            flexDirection: 'row', gap: 5, backgroundColor: selected ? '#f4d49c20' : pressed ? '#ffffff14' : 'transparent' })}>
          {all ? <Globe color={selected ? active : '#c1c1c7'} size={17} /> : <BuyIcon size={18} method={code} />}
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, fontWeight: '600', color: selected ? active : '#e4e4e7' }}>
            {all ? custom ? currency : t('packPay.more') : code}
          </Text>
        </Pressable>;
      })}
    </View>
    {open && <View className="mt-3">
      <View className="flex-row items-center gap-3">
        <View className="min-h-12 flex-1 flex-row items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3">
          <Search size={17} color="#a1a1aa" />
          <TextInput autoFocus autoCorrect={false} autoCapitalize="none" maxLength={50} className="min-h-12 flex-1" style={{ color: '#fff' }}
            value={search} onChangeText={setSearch} placeholderTextColor="#a1a1aa" accessibilityLabel={t('packPay.search')}
            placeholder={t('packPay.search')} returnKeyType="search" onSubmitEditing={() => {
              if (results.length === 1) change(results[0].code);
            }} />
        </View>
        <Pressable accessibilityRole="button" onPress={() => setSearch(null)} className="min-h-11 justify-center">
          <Text className="text-sm" style={{ color: '#fff' }}>{t('peerBuy.cancel')}</Text>
        </Pressable>
      </View>
      <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 256 }} key={search}>
        {results.map(({ code, name }) => <Pressable accessibilityRole="button" key={code} accessibilityState={{ selected: code === currency }}
          className="min-h-12 flex-row items-center gap-3 border-b border-white/10 px-2" onPress={() => change(code)}>
          <Text className="w-11 font-semibold" style={{ color: '#fff' }}>{code}</Text>
          <Text className="flex-1 text-zinc-300">{name}</Text>
          {currency === code && <Check size={17} color={active} />}
        </Pressable>)}
        {!results.length && <Text className="p-3 text-zinc-300">{t('packPay.none')}</Text>}
      </ScrollView>
    </View>}
  </View>;
}
