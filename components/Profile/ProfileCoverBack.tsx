import React from 'react';
import { StyleSheet, View } from 'react-native';
import ScreenHeader from '../ScreenHeader';
import { useAppTheme } from '../../context/ThemeContext';

/** Back over a profile's cover, on a squared dark chip so it reads on white banners too. */
export default function ProfileCoverBack({ canGoBack = true, onBackPress }: { canGoBack?: boolean; onBackPress?: () => void }) {
  const { skin, theme, isLight } = useAppTheme();
  const scroller = theme === 'scroller';
  return (
    <View className="dark-surface" pointerEvents="box-none" style={styles.inset}>
      {canGoBack && (
        <View pointerEvents="none" style={[
          styles.scrim,
          skin?.square && { borderRadius: 0 },
          scroller && { borderWidth: 0, borderRadius: 18 },
          scroller && !isLight && { backgroundColor: 'rgba(0,0,0,0.22)' },
        ]} />
      )}
      <ScreenHeader overlay plainBack title="" canGoBack={canGoBack} onBackPress={onBackPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  inset: { position: 'absolute', top: 2, left: 2, right: 0, height: 56 },
  scrim: { position: 'absolute', top: 10, left: 10, width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(10,10,12,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
});
