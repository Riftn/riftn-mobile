/**
 * While a team member is helping run someone's account, a small glass pill
 * says whose account this is and takes them back to their own in one tap.
 * Draws nothing outside a team session. Mirrors web's TeamSessionPill.
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from './ui/Icon';
import { navigationRef } from '../App';
import { ScreenNames } from '../navigation/ScreenNames';
import { tabBarPillTop } from '../navigation/tabBarLayout';
import { useBottomEdgeFree } from '../libs/bottomEdgeFree';
import { useEdgeToEdgeMedia } from '../libs/edgeToEdgeMedia';
import { useKeyboardLift } from '../hooks/useKeyboardLayout';
import { useAuthActions, useUser } from '../context/AuthContext';
import { switchBackFromTeam, useLiveTeamSession } from '../libs/team-session';

export default function TeamSessionPill() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { lift } = useKeyboardLift();
  const homeFree = useBottomEdgeFree();
  // Under a video or a story the window runs down behind Android's buttons too.
  const viewerUp = useEdgeToEdgeMedia() && Platform.OS === 'android';
  const edgeLift = homeFree || viewerUp ? insets.bottom : 0;
  const user = useUser();
  const { switchToProfile, openAddProfile } = useAuthActions();
  const session = useLiveTeamSession(user?.address ?? user?.walletAddress ?? null);
  const [busy, setBusy] = useState(false);
  if (!session || !user) return null;
  const owner = session.ownerUsername || user.username || '';

  // Android Home lifts the whole dock, including its gesture padding.
  const navTop = edgeLift + tabBarPillTop(insets.bottom, Platform.OS);
  const keyboardTop = edgeLift + lift;
  const visibleHeight = height - insets.top - insets.bottom - lift;
  const bottom = Math.max(
    insets.bottom + 84,
    navTop + 8,
    keyboardTop + Math.min(84, Math.max(8, visibleHeight - 56)),
  );

  const back = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await switchBackFromTeam(switchToProfile))) openAddProfile();
    } finally {
      setBusy(false);
    }
  };

  const openTeam = () => {
    if (!navigationRef.isReady()) return;
    (navigationRef.navigate as (name: string, params?: Record<string, unknown>) => void)(ScreenNames.AccountSettings, { initialTab: 'team' });
  };

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom }]}>
      <View style={styles.pill} testID="team-session-pill">
        <Icon name="Users" size={16} color="#D4D4D8" />
        <TouchableOpacity onPress={openTeam} activeOpacity={0.7} accessibilityRole="button" style={styles.labelHit}>
          <Text style={styles.label} numberOfLines={1}>
            {t('teamAccess.pill', 'Helping run @{{owner}}', { owner })}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => void back()} disabled={busy} activeOpacity={0.7} accessibilityRole="button">
          <View style={[styles.back, busy && styles.busy]}>
            <Text style={styles.backText}>{t('teamAccess.switchBack', 'Switch back')}</Text>
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 60,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: '92%',
    paddingVertical: 6,
    paddingLeft: 12,
    paddingRight: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(24, 24, 27, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  labelHit: {
    flexShrink: 1,
  },
  label: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  back: {
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  busy: {
    opacity: 0.45,
  },
  backText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
