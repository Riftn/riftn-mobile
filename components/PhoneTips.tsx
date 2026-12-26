import React, { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Txt } from './Txt';
import { reportNowPlaying, reportStopped, type PhoneTip } from '../services/tvNow.service';
import { tokenAmount } from '../lib/format';
import { colors, radius, spacing, s } from '../config/theme';
import { t } from '../lib/i18n';

const REPORT_MS = 10_000;
const SHOW_MS = 6_000;

/**
 * Lets the owner's phone tip whatever is playing here, and says so on screen
 * when it does. Shows nothing at all until a tip arrives.
 */
export function PhoneTips({ tokenId }: { tokenId: number | string }) {
  const [tips, setTips] = useState<PhoneTip[]>([]);

  useEffect(() => {
    let gone = false;
    const report = async () => {
      if (AppState.currentState !== 'active') return;
      const next = await reportNowPlaying(tokenId);
      if (!gone && next.length) setTips((old) => [...old, ...next]);
    };
    void report();
    const timer = setInterval(() => void report(), REPORT_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void report();
      else reportStopped(tokenId);
    });
    return () => {
      gone = true;
      clearInterval(timer);
      sub.remove();
      reportStopped(tokenId);
    };
  }, [tokenId]);

  // One at a time, each long enough to read from the sofa.
  const tip = tips[0];
  useEffect(() => {
    if (!tip) return;
    const timer = setTimeout(() => setTips((old) => old.slice(1)), SHOW_MS);
    return () => clearTimeout(timer);
  }, [tip]);

  if (!tip) return null;
  const amount = tokenAmount(tip.amount);
  return (
    <View style={styles.note} pointerEvents="none" accessibilityLiveRegion="polite">
      <Ionicons name="checkmark-circle" size={s(28)} color={colors.success} />
      <View>
        <Txt variant="card">{t('Tip sent')}</Txt>
        <Txt variant="meta" color={colors.neutrals[300]}>
          {tip.recipientName
            ? t('{amount} tokens to {name}', { amount, name: tip.recipientName })
            : t('{amount} tokens', { amount })}
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    position: 'absolute',
    top: spacing.xl,
    alignSelf: 'center',
    zIndex: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.button,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.cardSolid,
  },
});
