import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { RTL_ALIGN, useRtlRows } from '../../libs/rtl-rows';

/** The name at the top of a sheet: where reading starts, big enough to read first. */
const SheetTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const rtl = useRtlRows();
  return <Text accessibilityRole="header" style={[styles.title, rtl && RTL_ALIGN]}>{children}</Text>;
};

const styles = StyleSheet.create({
  // Written as a dark colour on purpose: the colour pass (libs/jsx/tone.js) turns it for System
  // Light, which class colours missed on Android (white words on the pale sheet in Global Chat).
  title: { color: '#FFFFFF', fontSize: 18, lineHeight: 24, fontWeight: '700', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8 },
});

export default SheetTitle;
