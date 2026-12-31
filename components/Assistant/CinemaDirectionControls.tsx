import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CINEMA_DIRECTION_FIELDS, normalizeCinemaDirection, type CinemaDirection, type CinemaField } from '../../libs/cinemaDirection';
import SheetModal from '../ui/SheetModal';
import { DrawerSurface } from '../ui/SheetGlass';
import Icon from '../ui/Icon';
import { usePickedChip } from '../page/PageKit';

interface Props {
  value: CinemaDirection;
  onChange: (value: CinemaDirection) => void;
  mode: string;
  disabled?: boolean;
}

export function CinemaDirectionControls({ value, onChange, mode, disabled }: Props) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [picker, setPicker] = useState<CinemaField | null>(null);
  const picked = usePickedChip();
  if (mode !== 'image' && mode !== 'video') return null;
  const direction = normalizeCinemaDirection(value);
  const text = (key: string, fallback: string) => t(`creator.cinema.${key}`, { defaultValue: fallback });
  const field = CINEMA_DIRECTION_FIELDS.find((entry) => entry.id === picker && (!entry.videoOnly || mode === 'video'));
  const close = () => setPicker(null);
  return (
    <View className="px-1">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} disabled={disabled} onPress={() => setExpanded(!expanded)} className="min-h-11 flex-row items-center justify-between">
        <Text className="font-semibold text-theme-neutrals-100">{text('title', 'Cinema direction')}</Text>
        <Icon name={expanded ? "ChevronUp" : "ChevronDown"} size={16} color="#A1A1AA" />
      </Pressable>
      {expanded && <>
        <View className="flex-row flex-wrap gap-1.5 pb-2">
          {CINEMA_DIRECTION_FIELDS.filter((entry) => !entry.videoOnly || mode === 'video').map((entry) => {
            const index = entry.options.indexOf(direction[entry.id] ?? '');
            const label = text(`${entry.id}.label`, entry.label);
            const selected = index >= 0 ? text(`${entry.id}.${index}`, entry.options[index]) : text('none', 'No direction');
            return <Pressable key={entry.id} accessibilityRole="button" accessibilityLabel={`${label}: ${selected}`} disabled={disabled} onPress={() => setPicker(entry.id)} accessibilityState={{ selected: index >= 0 }}>
              {/* The field's name until something is picked, then the pick itself. */}
              <View className={`h-8 justify-center rounded-lg border px-3 ${index >= 0 ? 'border-theme-neutrals-100 bg-theme-neutrals-700' : 'border-theme-neutrals-700 bg-theme-neutrals-800'}`} style={index >= 0 && picked?.box}>
                <Text className="text-[13px] font-semibold text-theme-neutrals-100" style={index >= 0 && picked?.word}>{index >= 0 ? selected : label}</Text>
              </View>
            </Pressable>;
          })}
        </View>
        {Object.keys(direction).length > 0 && <Pressable accessibilityRole="button" disabled={disabled} onPress={() => { onChange({}); close(); }} className="mt-3"><Text className="text-xs text-theme-neutrals-300 underline">{text('reset', 'Clear direction')}</Text></Pressable>}
      </>}
      <SheetModal visible={Boolean(field)} onRequestClose={close}>
        <View className="flex-1 justify-end">
          <Pressable accessibilityRole="button" accessibilityLabel={text('close', 'Close')} className="flex-1" onPress={close} />
          <View className="max-h-[75%] overflow-hidden rounded-t-[20px] p-4 pb-8">
            <DrawerSurface />
            <Text accessibilityRole="header" className="mb-3 text-lg font-semibold text-theme-neutrals-100">{field && text(`${field.id}.label`, field.label)}</Text>
            <ScrollView>{field && ['', ...field.options].map((option, index) => (
              <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked: (direction[field.id] ?? '') === option }} disabled={disabled} className="min-h-12 flex-row items-center gap-3 border-b border-white/10 py-3" onPress={() => { onChange(normalizeCinemaDirection({ ...direction, [field.id]: option })); close(); }}>
                <Text className="flex-1 text-theme-neutrals-100">{index ? text(`${field.id}.${index - 1}`, option) : text('none', 'No direction')}</Text>
                {(direction[field.id] ?? '') === option ? <Icon name="Check" size={16} color="#FFFFFF" /> : null}
              </Pressable>
            ))}</ScrollView>
            <Pressable accessibilityRole="button" onPress={close} className="mt-3 py-2"><Text className="text-center text-theme-neutrals-300">{text('close', 'Close')}</Text></Pressable>
          </View>
        </View>
      </SheetModal>
    </View>
  );
}
