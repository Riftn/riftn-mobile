import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';
import { playQuote, savePlayPrice, type PlayRule } from '../services/games.service';
import { errorLine } from '../libs/friendly-error';

export function ArcadePricing({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const priceLabel = t('arcade.pricePerStart');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<PlayRule['mode']>('daily');
  const [free, setFree] = useState('');
  const [price, setPrice] = useState('');
  const [message, setMessage] = useState('');
  if (!['okey', 'gratitude', 'spend', 'chestard'].includes(slug)) return null;

  async function change(save: boolean) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (save) {
        if (![price, free].every(value => /^\d+$/.test(value)) || Number(price) > 10000 || Number(free) > 100000000) {
          throw new Error('Enter whole numbers up to 10,000 RIFT and 100 million plays.');
        }
        await savePlayPrice(slug, { mode, free: Number(free), price: Number(price) });
        setMessage(Number(price) ? 'Pricing saved.' : 'All games are free.');
        setOpen(false);
      } else {
        const rule = await playQuote(slug);
        setMode(rule.mode);
        setPrice(String(rule.price));
        setFree(String(rule.free));
        setOpen(true);
      }
    } catch (error) {
      setMessage(errorLine(error, 'Could not update pricing.'));
    } finally {
      setBusy(false);
    }
  }
  const label = mode === 'daily' ? 'Free starts per player per UTC day' : 'Free starts across all players';
  const hint = 'Only new games count. Zero RIFT keeps play free. You get 90% and Riftn gets 10%.';
  const button = (title: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text className="text-theme-neutrals-100" style={{ fontWeight: '600', textDecorationLine: 'underline' }}>{title}</Text>
    </Pressable>
  );
  return <View style={{ gap: 6 }}>
    {button(open ? 'Cancel' : 'Set play price', () => open ? setOpen(false) : void change(false))}
    {open && <>
      {button(mode === 'daily' ? 'Daily allowance · Switch to total' : 'Game total · Switch to daily',
        () => setMode(mode === 'daily' ? 'total' : 'daily'))}
      <Text className="text-theme-neutrals-100">{label}</Text>
      <TextInput accessibilityLabel={label} keyboardType="number-pad" value={free} onChangeText={setFree}
        className="text-theme-neutrals-100" style={{ borderColor: '#888', borderWidth: 1, borderRadius: 12, padding: 10 }} />
      <Text className="text-theme-neutrals-100">{priceLabel}</Text>
      <TextInput accessibilityLabel={priceLabel} keyboardType="number-pad" value={price} onChangeText={setPrice}
        className="text-theme-neutrals-100" style={{ borderColor: '#888', borderWidth: 1, borderRadius: 12, padding: 10 }} />
      <Text className="text-theme-neutrals-400">{hint}</Text>
      {button('Save pricing', () => void change(true))}
    </>}
    {!!message && <Text accessibilityLiveRegion="polite" className="text-theme-neutrals-100">{message}</Text>}
  </View>;
}
