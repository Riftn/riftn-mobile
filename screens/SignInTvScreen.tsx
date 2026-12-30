import { useTranslation as _useCopy } from 'react-i18next';
import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  ActivityIndicator,
  ScrollView,
  Keyboard,
} from 'react-native';
import { ButtonLoader } from '../components/DeHubLoader';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { ScreenNames } from '../navigation/ScreenNames';
import type { AppStackParamList } from '../navigation/types';
import ScreenHeader from '../components/ScreenHeader';
import { KitButton, ScenePane, usePageTop } from "../components/page/PageKit";
import NowOnTvCard from '../components/TV/NowOnTvCard';
import Icon from '../components/ui/Icon';
import StatusNote from '../components/ui/StatusNote';
import { toastError, toastSuccess } from '../libs';
import {
  lookupPairing,
  resolvePairing,
  normalisePairingCode,
  isCompletePairingCode,
  type TvPairingTarget,
} from '../services/tvPairing.service';

type Phase = 'entry' | 'confirm' | 'done';

/**
 * Signing a television in from this phone.
 *
 * The screen is deliberately two steps rather than one. Typing a code and
 * having it take effect immediately is faster and wrong: what is being
 * authorised here is a full session on a device the person may not be able to
 * see, and the only thing standing between that and a device-code phishing
 * attack is a human reading "Riftn TV (SHIELD Android TV)" and deciding whether
 * that is the television in front of them.
 *
 * So: type the code, see what it is, then approve. The warning is stated in
 * plain terms on the confirm step rather than buried, because the failure mode
 * is somebody approving a code that arrived by message.
 */
export default function SignInTvScreen() {
  const raw = useRoute<RouteProp<AppStackParamList, ScreenNames.SignInTv>>().params?.code;
  const linked = normalisePairingCode(raw ?? '');
  return <PairTv key={linked} linked={linked} />;
}

function PairTv({ linked }: { linked: string }) {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const pageTop = usePageTop(16);
  const [code, setCode] = useState(linked);
  const [phase, setPhase] = useState<Phase>('entry');
  const [target, setTarget] = useState<TvPairingTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [notFound, setNotFound] = useState(false);
  // The lookup failed without an answer about the code (offline, timeout,
  // server fault). Kept apart from notFound so a good code is not blamed.
  const [lookupError, setLookupError] = useState<'error' | 'rate-limit' | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const answering = React.useRef(false);
  const [decision, setDecision] = useState<boolean | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const active = React.useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const complete = isCompletePairingCode(code);

  // Look the code up as soon as it is complete. It saves a tap, and — more to
  // the point — it means the device name is on screen before anyone has
  // decided anything.
  useEffect(() => {
    if (phase !== 'entry') return;
    if (!complete) {
      setBusy(false);
      return;
    }
    let cancelled = false;
    setBusy(true);
    setNotFound(false);
    setLookupError(null);
    (async () => {
      const found = await lookupPairing(code);
      if (cancelled) return;
      setBusy(false);
      if (found === 'error' || found === 'rate-limit') {
        setLookupError(found);
      } else if (found) {
        Keyboard.dismiss();
        setTarget(found);
        setPhase('confirm');
      } else {
        setNotFound(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, complete, phase, retryKey]);

  const answer = useCallback(
    async (approve: boolean) => {
      if (answering.current) return;
      answering.current = true;
      setUncertain(false);
      setDecision(approve);
      const ok = await resolvePairing(code, approve);
      if (!active.current) return;
      answering.current = false;
      setDecision(null);
      if (ok === 'error') {
        setUncertain(true);
        return;
      }
      if (!ok) {
        toastError(t('tv.pairCodeExpired'));
        setPhase('entry');
        setCode('');
        return;
      }
      if (approve) {
        setPhase('done');
      } else {
        toastSuccess(t('tv.pairRefused'));
        setPhase('entry');
        setCode('');
      }
    },
    [code, t],
  );

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <ScreenHeader title={t('settings.signInTv')} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingTop: pageTop, paddingBottom: insets.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
      >
        {phase === 'entry' && (
          <ScenePane gutter={16}>
            <Text className="text-theme-neutrals-300 text-sm mb-4">
              {t('tv.pairIntro')}
            </Text>

            <TextInput
              value={code}
              onChangeText={(v) => {
                setCode(normalisePairingCode(v));
                setNotFound(false);
                setLookupError(null);
              }}
              placeholder={_copy("copy.713d24d02e26", { defaultValue: "XXXX-XXXX" })}
              placeholderTextColor="#6F7174"
              autoCapitalize="characters"
              autoCorrect={false}
              autoFocus
              maxLength={9}
              className="border border-white/10 bg-white/5 rounded-[12px] px-4 py-4 text-white text-2xl font-bold"
              style={{ letterSpacing: 6, textAlign: 'center' }}
            />

            {busy && (
              <View className="flex-row items-center justify-center mt-4">
                <ActivityIndicator size="small" color="#9ca3af" />
                <Text className="text-theme-neutrals-400 text-xs ml-2">{t('setProfile.checking')}</Text>
              </View>
            )}

            {notFound && !busy && (
              <Text className="text-white/80 text-sm mt-4 text-center">
                {t('tv.pairNotFound')}
              </Text>
            )}

            {lookupError && !busy && (
              <View className="items-center mt-4">
                <Text className="text-white/80 text-sm text-center">
                  {lookupError === 'rate-limit' ? t('tv.pairWaitToRetry') : t('common.somethingWentWrong')}
                </Text>
                <View className="mt-3">
                  <KitButton fit style={{ minHeight: 44, minWidth: 44 }} variant="quiet" label={t('common.retry')} onPress={() => setRetryKey((k) => k + 1)} />
                </View>
              </View>
            )}
          </ScenePane>
        )}

        {phase === 'confirm' && !!target && (
          <ScenePane gutter={16}>
            <View className="items-center py-4 mb-4">
              <Icon name="Tv" size={32} color="#9ca3af" />
              <Text className="text-white text-lg font-bold mt-3" style={{ width: '100%', flexShrink: 1, textAlign: 'center' }}>
                {target.deviceName}
              </Text>
              <Text className="text-theme-neutrals-400 text-sm mt-1">
                {t('tv.wantsToSignIn')}
              </Text>
            </View>

            {/* Stated plainly, on the step where the decision is made. The
                failure mode for every device-code flow ever built is somebody
                approving a code that arrived by message. */}
            <StatusNote style={{ marginBottom: 16 }}>{t('tv.pairWarning')}</StatusNote>

            <View style={{ gap: 12 }}>
              <KitButton
                fit
                style={{ minHeight: 44 }}
                label={t('tv.pairApprove')}
                icon={decision === true ? <ButtonLoader /> : undefined}
                disabled={decision !== null}
                onPress={() => void answer(true)}
              />
              <KitButton fit style={{ minHeight: 44 }} variant="quiet" label={t('tv.pairDeny')} icon={decision === false ? <ButtonLoader /> : undefined}
                disabled={decision !== null} onPress={() => void answer(false)} />
              {uncertain && (
                <Text accessibilityRole="alert" accessibilityLiveRegion="polite" className="text-white text-sm">
                  {t('tv.pairCheckTv')}
                </Text>
              )}
            </View>
          </ScenePane>
        )}

        {phase === 'done' && (
          <ScenePane gutter={16} style={{ alignItems: 'center' }} openStyle={{ paddingVertical: 64 }}>
            <Icon name="CircleCheck" size={44} color="#F4F4F5" />
            <Text className="text-white text-lg font-bold mt-4">{t('tv.pairDoneTitle')}</Text>
            <Text className="text-theme-neutrals-500 text-sm mt-2 text-center px-8">
              {t('tv.pairDoneBody')}
            </Text>
            <View className="self-stretch mt-8"><NowOnTvCard /></View>
          </ScenePane>
        )}
      </ScrollView>
    </View>
  );
}
