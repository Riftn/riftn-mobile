import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { useTranslation } from 'react-i18next';
import { KitButton, ScenePane, useFlatPage } from '../../page/PageKit';
import type { PokerHandView, PokerMove, PokerTable } from '../../../services/poker.service';
import { chips } from './words';

/** Fold, call and raise. The slider opens on the first tap of Raise. */
export default function PokerActions({ table, hand, busy, onMove }: { table: PokerTable; hand: PokerHandView; busy: boolean; onMove: (move: PokerMove) => void }) {
  const { t } = useTranslation();
  const flat = useFlatPage();
  const options = hand.options!;
  const [to, setTo] = useState(options.minTo);
  const [raising, setRaising] = useState(false);
  const turnKey = `${hand.number}-${hand.street}-${options.minTo}-${options.call}`;
  useEffect(() => { setTo(options.minTo); setRaising(false); }, [turnKey, options.minTo]);

  const mine = table.seats[table.mySeat!];
  const match = mine.bet + options.call;
  const clamp = (n: number) => Math.min(options.maxTo, Math.max(options.minTo, Math.round(n)));
  const all = options.maxTo === mine.bet + mine.stack;
  const presets = [
    { label: t('games.poker.min'), to: options.minTo },
    { label: t('games.poker.halfPot'), to: clamp(match + (hand.pot + options.call) / 2) },
    { label: t('games.poker.fullPot'), to: clamp(match + hand.pot + options.call) },
    { label: all ? t('games.poker.allIn') : t('games.poker.max'), to: options.maxTo },
  ].filter((preset, i, list) => list.findIndex((other) => other.to === preset.to) === i);

  return (
    <View style={{ gap: 8 }}>
      {raising ? (
        <View style={!flat && styles.close}><ScenePane gutter={8}>
          <Slider accessibilityLabel={t('games.poker.raiseTo')} style={{ height: 40 }} minimumValue={options.minTo} maximumValue={options.maxTo} value={to}
            onValueChange={(next) => setTo(next >= options.maxTo - table.small / 2 ? options.maxTo : clamp(Math.round(next / table.small) * table.small))}
            minimumTrackTintColor="#FFFFFF" maximumTrackTintColor="rgba(255,255,255,0.25)" thumbTintColor="#FFFFFF" />
          <View style={styles.presets}>
            {presets.map((preset) => (
              <Pressable key={preset.label} onPress={() => setTo(preset.to)} accessibilityRole="button" accessibilityState={{ selected: to === preset.to }} style={styles.preset}>
                <Text style={[styles.presetText, { color: to === preset.to ? '#FFFFFF' : '#A1A1AA' }]}>{preset.label}</Text>
              </Pressable>
            ))}
          </View>
        </ScenePane></View>
      ) : null}
      <View style={styles.row}>
        <KitButton style={styles.key} variant="quiet" disabled={busy} onPress={() => onMove({ type: 'fold' })} label={t('games.poker.fold')} />
        <KitButton style={styles.key} variant={options.canRaise ? 'quiet' : 'primary'} disabled={busy} onPress={() => onMove({ type: options.canCheck ? 'check' : 'call' })}
          label={options.canCheck ? t('games.poker.check') : t('games.poker.call', { n: chips(options.call) })} />
        {options.canRaise ? (
          <KitButton style={styles.key} disabled={busy} onPress={() => (raising || options.minTo === options.maxTo ? onMove({ type: 'raise', to }) : setRaising(true))}
            label={all && to === options.maxTo ? t('games.poker.allIn') : raising ? t('games.poker.raiseBy', { n: chips(to) }) : t('games.poker.raise')} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  key: { flex: 1 },
  /** Takes back the room a pane keeps below itself. */
  close: { marginBottom: -10 },
  presets: { flexDirection: 'row', justifyContent: 'space-between' },
  preset: { minHeight: 44, minWidth: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  presetText: { fontSize: 13, fontWeight: '600' },
});
