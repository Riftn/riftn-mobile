import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { Txt } from './Txt';
import { Focusable } from './Focusable';
import { TVFocusGuideView } from '../lib/tv';
import { sendReport, type ReportResult, type ReportTarget } from '../services/report.service';
import { colors, radius, spacing, s } from '../config/theme';
import { t } from '../lib/i18n';

/** The ids the server knows, in the order the phone app lists them. */
const CONTENT_REASONS: [string, string][] = [
  ['sexual_content', 'Sexual content'],
  ['violent_content', 'Violent or graphic content'],
  ['hateful_content', 'Hateful content'],
  ['harassment_bullying', 'Harassment or bullying'],
  ['harmful_dangerous', 'Harmful or dangerous acts'],
  ['child_abuse', 'Child abuse'],
  ['misinformation', 'Misinformation'],
  ['spam_misleading', 'Spam or misleading'],
  ['scam_fraud', 'Scam or fraud'],
  ['infringes_rights', 'Infringes my rights'],
];

const COMMENT_REASONS: [string, string][] = [
  ['sexual_content', 'Sexual content'],
  ['violence', 'Violence'],
  ['hate_speech', 'Hate speech'],
  ['harassment', 'Harassment'],
  ['misinformation', 'Misinformation'],
  ['spam', 'Spam'],
  ['scam_or_fraud', 'Scam or fraud'],
  ['other', 'Other'],
];

const RESULT: Record<ReportResult, string> = {
  sent: 'Thanks. Our moderators will take a look.',
  already: 'You already reported this. We are looking at it.',
  failed: 'Your report could not be sent. Try again.',
};

/** Pick a reason and it is sent: one press, no typing on a remote. */
export function ReportSheet({
  target,
  isSignedIn,
  onClose,
}: {
  target: ReportTarget;
  isSignedIn: boolean;
  onClose: () => void;
}) {
  const [result, setResult] = useState<ReportResult | null>(null);
  const [sending, setSending] = useState(false);
  const busy = useRef(false);
  const closed = useRef(false);

  useEffect(() => {
    closed.current = false;
    return () => { closed.current = true; };
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const send = async (reason: string) => {
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    const next = await sendReport(target, reason);
    busy.current = false;
    if (closed.current) return;
    setSending(false);
    setResult(next);
  };

  const comment = target.kind === 'comment';
  const picking = isSignedIn && !result && !sending;
  const detail = !isSignedIn
    ? t('Sign in on this TV to report it, or report it from riftn.com on another device.')
    : sending
      ? t('Sending…')
      : result
        ? t(RESULT[result])
        : t('What is wrong with it?');

  return (
    <View style={styles.scrim}>
      <TVFocusGuideView autoFocus trapFocusUp trapFocusDown trapFocusLeft trapFocusRight style={styles.panel}>
        <Txt variant="title">{comment ? t('Report comment') : t('Report')}</Txt>
        <Txt variant="body" color={colors.neutrals[300]}>{detail}</Txt>
        <View style={styles.options}>
          {picking && (comment ? COMMENT_REASONS : CONTENT_REASONS).map(([id, label], index) => (
            <Option key={id} label={t(label)} autoFocus={index === 0} onPress={() => void send(id)} />
          ))}
          {result === 'failed' && <Option label={t('Try again')} onPress={() => setResult(null)} />}
          <Option key={picking ? 'cancel' : 'close'} label={t('Close')} autoFocus={!picking} onPress={onClose} />
        </View>
      </TVFocusGuideView>
    </View>
  );
}

function Option({ label, onPress, autoFocus }: { label: string; onPress: () => void; autoFocus?: boolean }) {
  return (
    <Focusable
      accessibilityLabel={label}
      onPress={onPress}
      autoFocus={autoFocus}
      scaleOnFocus={false}
      ring={false}
      borderRadius={radius.button}
    >
      {(focused) => (
        <View style={[styles.option, focused && styles.optionFocused]}>
          <Txt variant="card" color={focused ? colors.controlFocusedForeground : colors.foreground}>{label}</Txt>
        </View>
      )}
    </Focusable>
  );
}

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 60,
  },
  panel: {
    width: s(620),
    padding: spacing.xl,
    borderRadius: radius.xl,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.cardSolid,
    gap: spacing.md,
  },
  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  option: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.control,
  },
  optionFocused: {
    backgroundColor: colors.controlFocused,
    borderColor: colors.borderFocused,
  },
});
