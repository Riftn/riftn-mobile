import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { RTL_ALIGN, onwardChevron, useRtlRows } from '../../libs/rtl-rows';
import Icon, { type IconName } from './Icon';

/** One thing to do in a sheet: icon, words, and what it is set to. Lines up with `SheetTitle`. */
const SheetRow: React.FC<{
  icon: IconName | React.ReactElement;
  label: string;
  onPress: () => void;
  hint?: string;
  /** Already on: shows a tick. */
  on?: boolean;
  /** Opens another page: shows the arrow. */
  opens?: boolean;
  /** Takes something away: red words. */
  danger?: boolean;
  /** A short number or word at the end of the row. */
  end?: string;
  testID?: string;
}> = ({ icon, label, onPress, hint, on, opens, danger, end, testID }) => {
  const rtl = useRtlRows();
  const ink = danger ? '#F87171' : '#FFFFFF';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      accessibilityState={on === undefined ? undefined : { selected: on }}
      testID={testID}
      style={({ pressed }) => [styles.row, rtl && styles.rtl, pressed && styles.pressed]}
    >
      {typeof icon === 'string' ? <Icon name={icon} size={20} color={ink} /> : icon}
      <View style={styles.words}>
        <Text style={[styles.label, { color: ink }, rtl && RTL_ALIGN]}>{label}</Text>
        {hint ? <Text style={[styles.hint, rtl && RTL_ALIGN]}>{hint}</Text> : null}
      </View>
      {end ? <Text style={styles.hint}>{end}</Text> : null}
      {on ? <Icon name="Check" size={18} color={ink} /> : null}
      {opens ? <Icon name={onwardChevron(rtl)} size={18} color="#A1A1AA" /> : null}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 20, paddingVertical: 10 },
  rtl: { flexDirection: 'row-reverse' },
  pressed: { opacity: 0.7 },
  words: { flex: 1 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  hint: { color: '#A1A1AA', fontSize: 13, lineHeight: 18 },
});

export default SheetRow;
