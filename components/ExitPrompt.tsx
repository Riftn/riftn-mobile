import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Txt } from './Txt';
import { Focusable } from './Focusable';
import { TVFocusGuideView } from '../lib/tv';
import { colors, radius, spacing, s } from '../config/theme';
import { t } from '../lib/i18n';

export interface ExitPromptProps {
  onStay: () => void;
  onLeave: () => void;
}

/**
 * "Are you sure you want to leave?" for Back on Home.
 *
 * Stay has the focus, so a stray second Back or OK keeps the viewer in the
 * app. Focus is trapped in the card so the side menu behind it cannot take it.
 */
export function ExitPrompt({ onStay, onLeave }: ExitPromptProps) {
  return (
    <View style={styles.scrim}>
      <TVFocusGuideView autoFocus trapFocusUp trapFocusDown trapFocusLeft trapFocusRight style={styles.panel}>
        <Txt variant="title">{t('Are you sure you want to leave?')}</Txt>
        <Txt variant="body" color={colors.neutrals[300]}>{t('Riftn TV will close.')}</Txt>
        <View style={styles.actions}>
          <Action label={t('Stay')} icon="arrow-back" autoFocus onPress={onStay} />
          <Action label={t('Leave')} icon="exit-outline" onPress={onLeave} />
        </View>
      </TVFocusGuideView>
    </View>
  );
}

function Action({
  label,
  icon,
  onPress,
  autoFocus,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  autoFocus?: boolean;
}) {
  return (
    <Focusable onPress={onPress} autoFocus={autoFocus} scaleOnFocus={false} ring={false} borderRadius={radius.button}>
      {(focused) => (
        <View style={[styles.action, focused && styles.actionFocused]}>
          <Ionicons name={icon} size={s(20)} color={focused ? colors.controlFocusedForeground : colors.foreground} />
          <Txt variant="card" color={focused ? colors.controlFocusedForeground : colors.foreground}>
            {label}
          </Txt>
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
    zIndex: 80,
  },
  panel: {
    width: s(520),
    padding: spacing.xl,
    borderRadius: radius.xl,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.cardSolid,
    gap: spacing.md,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.button,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.control,
  },
  actionFocused: {
    backgroundColor: colors.controlFocused,
    borderColor: colors.borderFocused,
  },
});
