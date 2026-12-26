import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Txt } from './Txt';
import { queryClient } from '../config/queryClient';
import { buttonPad, colors, radius, spacing, OVERSCAN, s } from '../config/theme';
import { t } from '../lib/i18n';

/** Says the connection is gone, and reloads what failed once it is back. */
export function OfflineNotice() {
  const [offline, setOffline] = useState(() => navigator.onLine === false);
  useEffect(() => {
    const lost = () => setOffline(true);
    const found = () => {
      setOffline(false);
      void queryClient.refetchQueries({ type: 'active' });
    };
    window.addEventListener('offline', lost);
    window.addEventListener('online', found);
    return () => {
      window.removeEventListener('offline', lost);
      window.removeEventListener('online', found);
    };
  }, []);

  if (!offline) return null;
  return (
    <View style={styles.wrapper} pointerEvents="none">
      <View style={styles.notice}>
        <Ionicons name="cloud-offline-outline" size={s(20)} color={colors.foreground} />
        <Txt variant="card">{t('Could not reach Riftn. Check the connection.')}</Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: OVERSCAN.y,
    alignItems: 'center',
    zIndex: 100,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    ...buttonPad,
    borderRadius: radius.button,
    borderWidth: s(1),
    borderColor: colors.border,
    backgroundColor: colors.cardSolid,
  },
});
