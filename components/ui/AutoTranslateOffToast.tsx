import React, { useState, useSyncExternalStore } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { toast } from 'sonner-native';
import { useTranslation } from 'react-i18next';
import GlassToast from './GlassToast';
import CustomSwitch from './CustomSwitch';
import { autoTranslateEnabled, setAutoTranslateEnabled, subscribeAutoTranslate } from '../../libs/auto-translate-setting';
import { ensureAiConsent, hasAiConsent } from '../../libs/ai-consent';

const TOAST_ID = 'auto-translate-off';

/** Turning it on again may need the App Store build's AI permission first. */
export async function switchAutoTranslate(next: boolean): Promise<void> {
  if (next && !hasAiConsent() && !(await ensureAiConsent())) return;
  setAutoTranslateEnabled(next);
}

export const AutoTranslateOffCard: React.FC = () => {
  const { t } = useTranslation();
  const on = useSyncExternalStore(subscribeAutoTranslate, autoTranslateEnabled);
  const [touched, setTouched] = useState(false);
  const flip = () => {
    setTouched(true);
    void switchAutoTranslate(!on);
  };

  return (
    <GlassToast
      title={t('autoTranslate.title', { defaultValue: 'Auto-translate' })}
      description={touched && !on
        ? t('autoTranslate.offNote', { defaultValue: 'Off. Tap Translate on any post when you want one. Turn it back on in Settings > Appearance.' })
        : t('autoTranslate.nudge', { defaultValue: 'You went back to the original twice. Turn auto-translate off?' })}
      onClose={() => toast.dismiss(TOAST_ID)}
    >
      <TouchableOpacity activeOpacity={0.85} onPress={flip} accessible={false}>
        <View
          className="mt-3 min-h-11 w-full flex-row items-center justify-between rounded-xl bg-white/10 px-3"
          style={{ borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' }}
        >
          <Text className="text-sm font-semibold text-white">
            {on ? t('autoTranslate.on', { defaultValue: 'On' }) : t('autoTranslate.off', { defaultValue: 'Off' })}
          </Text>
          <CustomSwitch
            value={on}
            onValueChange={flip}
            accessibilityLabel={t('autoTranslate.title', { defaultValue: 'Auto-translate' })}
          />
        </View>
      </TouchableOpacity>
    </GlassToast>
  );
};

/** Offers the auto-translate switch right where the reader keeps undoing it. */
export function showAutoTranslateOffToast() {
  return toast.custom(<AutoTranslateOffCard />, { id: TOAST_ID, duration: 10_000 });
}
