/**
 * The step between the mature content switch and mature content: a date of
 * birth that makes the reader 18 or over. Mirrors web's MatureAgeSheet.
 *
 * A date given at sign-up is shown to confirm, and cannot be edited here: a
 * switch that lets you try another birthday checks nothing. For the same
 * reason a first answer is saved even when it is under 18.
 *
 * The first time, the server also wants to see an adult: the sheet turns into
 * the age check, and mature content comes on when that passes. Someone whose ID
 * is waiting, or was sent back, lands on that at once.
 *
 * @module components/Settings/MatureAgeSheet
 */
import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useTranslation } from 'react-i18next';
import GlassModal from '../ui/GlassModal';
import Icon from '../ui/Icon';
import PrimaryButton from '../ui/PrimaryButton';
import AgeCheckSteps from '../AgeCheck/AgeCheckSteps';
import { useUser } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { useAgeCheckStatus } from '../../hooks/useAgeCheckStatus';
import { needsAgeCheck, useMatureContent } from '../../hooks/useMatureContent';
import { ADULT_AGE, ageOn, BIRTH_DATE_PREF, birthFromIso, birthToIso } from '../../libs/birth-date';
import { readAccountPrefs, saveAccountPrefs } from '../../libs/feed-interests';
import { toastError, toastSuccess } from '../../libs/toast';

interface MatureAgeSheetProps {
  visible: boolean;
  onClose: () => void;
  /** The question was answered, whichever way. */
  onAnswered?: () => void;
}

const MatureAgeSheet: React.FC<MatureAgeSheetProps> = ({ visible, onClose, onAnswered }) => {
  const { t, i18n } = useTranslation();
  const { isLight } = useAppTheme();
  const user = useUser() as any;
  const wallet = String(user?.walletAddress || user?.address || '').toLowerCase();
  const { turnOnMatureContent } = useMatureContent();
  const [saved, setSaved] = useState<Date | null>(null);
  const [picked, setPicked] = useState<Date | null>(null);
  const [picking, setPicking] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  /** The date of birth that still needs the age check. */
  const [unproven, setUnproven] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !wallet) return;
    let live = true;
    setPicked(null);
    setUnproven(null);
    setPicking(false);
    setLoading(true);
    readAccountPrefs(wallet)
      .then((prefs) => { if (live) setSaved(birthFromIso(prefs[BIRTH_DATE_PREF])); })
      // Offline: they can still pick a date, and saving it says what went wrong.
      .catch(() => { if (live) setSaved(null); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [visible, wallet]);

  const birth = saved ?? picked;
  const underAge = !!saved && ageOn(saved) < ADULT_AGE;

  const { data: standing, refetch: readStanding } = useAgeCheckStatus(visible);
  const known = saved && !underAge ? birthToIso(saved) : null;
  const halfway = standing?.status === 'review' || standing?.status === 'rejected';
  useEffect(() => { if (visible && !loading && known && halfway) setUnproven(known); }, [visible, loading, known, halfway]);

  const turnOn = async (iso: string) => {
    try {
      await turnOnMatureContent(iso);
    } catch (error) {
      if (!needsAgeCheck(error)) throw error;
      // Known before the sheet changes, so it changes once.
      await readStanding();
      setUnproven(iso);
      return;
    }
    if (unproven) toastSuccess(t('ageCheck.done', 'Age check passed. Mature content is on.'));
    onAnswered?.();
    onClose();
  };

  const passed = (iso: string) => turnOn(iso).catch((error) => {
    setUnproven(null);
    toastError(error, t('copy.e0a91d4247fc', { defaultValue: 'Could not save that. Try again.' }));
  });

  const confirm = async () => {
    if (!birth || saving) return;
    setSaving(true);
    try {
      if (!saved) {
        // Read again first: a date from another device wins over a new one.
        const known = birthFromIso((await readAccountPrefs(wallet))[BIRTH_DATE_PREF]);
        if (known) {
          setSaved(known);
          return;
        }
        await saveAccountPrefs(wallet, { [BIRTH_DATE_PREF]: birthToIso(birth) });
        setSaved(birth);
      }
      if (ageOn(birth) < ADULT_AGE) return;
      await turnOn(birthToIso(birth));
    } catch (error) {
      toastError(error, t('copy.e0a91d4247fc', { defaultValue: 'Could not save that. Try again.' }));
    } finally {
      setSaving(false);
    }
  };

  const keepOff = () => {
    onAnswered?.();
    onClose();
  };

  const title = underAge
    ? t('matureAge.tooYoungTitle', 'Mature content stays off')
    : saved
    ? t('matureAge.confirmTitle', 'Is this your date of birth?')
    : t('matureAge.title', 'When were you born?');
  const body = underAge
    ? t('matureAge.tooYoung', { defaultValue: 'You need to be {{age}} or older to see mature content.', age: ADULT_AGE })
    : t('matureAge.body', { defaultValue: 'Mature content is only for people {{age}} and over. Your birthday stays private.', age: ADULT_AGE });
  const dateText = birth?.toLocaleDateString(i18n.language?.replace('_', '-') || undefined, { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <GlassModal visible={visible} onClose={saving ? () => {} : onClose} presentation="bottom" dragFromContent dismissible={!saving}>
      {unproven ? <AgeCheckSteps initial={standing} onPassed={() => void passed(unproven)} onClose={() => { void readStanding(); onClose(); }} /> : <View style={s.body}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.copy} accessibilityRole={underAge ? 'alert' : undefined}>{body}</Text>

        {saved ? (
          <Text style={s.date}>{dateText}</Text>
        ) : (
          <TouchableOpacity
            onPress={() => setPicking(true)}
            disabled={loading || saving}
            accessibilityRole="button"
            accessibilityLabel={t('welcome.about.birthday', 'Date of birth')}
            accessibilityValue={dateText ? { text: dateText } : undefined}
            style={s.field}
          >
            <Icon name="Calendar" size={20} color="#A1A1AA" />
            <Text style={dateText ? s.fieldText : s.fieldHint}>{dateText ?? t('welcome.about.pick', 'Pick your birthday')}</Text>
          </TouchableOpacity>
        )}
        {picking && !saved && (
          <DateTimePicker
            value={picked ?? new Date(2000, 0, 1)}
            mode="date"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            maximumDate={new Date()}
            minimumDate={new Date(1900, 0, 1)}
            themeVariant={isLight ? 'light' : 'dark'}
            onChange={(event, date) => {
              if (Platform.OS !== 'ios') setPicking(false);
              if (event.type !== 'dismissed' && date) setPicked(date);
            }}
          />
        )}

        <View style={s.actions}>
          {!underAge && (
            <PrimaryButton
              large
              title={t('matureAge.confirm', 'Show mature content')}
              loading={loading || saving}
              disabled={!birth}
              onPress={() => void confirm()}
            />
          )}
          <TouchableOpacity onPress={keepOff} disabled={saving} accessibilityRole="button" style={s.ghost}>
            <Text style={s.ghostText}>{underAge ? t('common.close', 'Close') : t('matureAge.keepOff', 'Keep it off')}</Text>
          </TouchableOpacity>
        </View>
      </View>}
    </GlassModal>
  );
};

export default MatureAgeSheet;

const s = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, gap: 18 },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '700', textAlign: 'center' },
  copy: { color: '#A1A1AA', fontSize: 14, lineHeight: 20, textAlign: 'center', maxWidth: 320, alignSelf: 'center' },
  date: { color: '#FFFFFF', fontSize: 20, fontWeight: '700', textAlign: 'center' },
  field: {
    height: 54, borderRadius: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)',
  },
  fieldText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  fieldHint: { color: '#A1A1AA', fontSize: 16, fontWeight: '500' },
  actions: { alignSelf: 'stretch', gap: 6 },
  ghost: { height: 46, alignItems: 'center', justifyContent: 'center' },
  ghostText: { color: '#FFFFFF', fontSize: 15, fontWeight: '500' },
});
