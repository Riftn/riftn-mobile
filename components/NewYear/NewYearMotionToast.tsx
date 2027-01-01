import React from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner-native';
import { useActiveScreenEffect } from '../../hooks/useScreenActivity';
import { bootRevealed } from '../../libs/bootReveal';
import { isLowEndDevice } from '../../libs/deviceTier';
import { markNewYearMotionAsked, newYearMotionAsked, setNewYearMotion, useNewYearMotion } from '../../libs/newYearMotion';
import { HAS_SKIA } from '../../libs/skia';
import GlassToast from '../ui/GlassToast';
import { useNewYear } from './useNewYear';

const TOAST_ID = 'new-year-motion';
const STAY_MS = 15_000;
const DELAY_MS = 4_000;

export function NewYearMotionCard() {
  const { t } = useTranslation();
  const close = () => toast.dismiss(TOAST_ID);
  return (
    <GlassToast
      title={t('newYearMotion.still')}
      onClose={close}
      actionLabel={t('newYearMotion.start')}
      onActionPress={() => {
        setNewYearMotion(true);
        close();
      }}
    />
  );
}

/** Once, on Home: the phone asks for less motion, so the fireworks stand still. */
export default function NewYearMotionToast() {
  const { still } = useNewYearMotion();
  const offer = useNewYear() && still && HAS_SKIA && !isLowEndDevice();

  useActiveScreenEffect(() => {
    if (!offer || newYearMotionAsked()) return;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = () => {
      if (!bootRevealed) {
        timer = setTimeout(attempt, DELAY_MS);
        return;
      }
      markNewYearMotionAsked();
      toast.custom(<NewYearMotionCard />, { id: TOAST_ID, duration: STAY_MS });
    };
    timer = setTimeout(attempt, DELAY_MS);
    return () => clearTimeout(timer);
  }, [offer]);

  return null;
}
