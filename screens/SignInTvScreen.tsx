import ThemePanel from '../components/ui/ThemePanel';
import { useTranslation as _useCopy } from 'react-i18next';
import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Keyboard,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { ScreenNames } from '../navigation/ScreenNames';
import type { AppStackParamList } from '../navigation/types';
import ScreenHeader from '../components/ScreenHeader';
import { ScenePane } from "../components/page/PageKit";
import NowOnTvCard from '../components/TV/NowOnTvCard';
import Icon from '../components/ui/Icon';
import GlassIndicator, { GLASS_SHADOW } from '../components/ui/GlassIndicator';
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
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // A TV's own link (riftn.com/link?code=...) brings its code along.
  const linked = useRoute<RouteProp<AppStackParamList, ScreenNames.SignInTv>>().params?.code;
  const [code, setCode] = useState(() => normalisePairingCode(linked ?? ''));
  const [phase, setPhase] = useState<Phase>('entry');
  const [target, setTarget] = useState<TvPairingTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [notFound, setNotFound] = useState(false);
  // The lookup failed without an answer about the code (offline, timeout,
  // server fault). Kept apart from notFound so a good code is not blamed.
  const [lookupError, setLookupError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const complete = isCompletePairingCode(code);

  // Look the code up as soon as it is complete. It saves a tap, and — more to
  // the point — it means the device name is on screen before anyone has
  // decided anything.
  useEffect(() => {
    if (!complete || phase !== 'entry') return;
    let cancelled = false;
    setBusy(true);
    setNotFound(false);
    setLookupError(false);
    (async () => {
      const found = await lookupPairing(code);
      if (cancelled) return;
      setBusy(false);
      if (found === 'error') {
        setLookupError(true);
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
      setBusy(true);
      const ok = await resolvePairing(code, approve);
      setBusy(false);
      if (!ok) {
        toastError(t('tv.pairCodeExpired'));
        setPhase('entry');
        setCode('');
        return;
      }
      if (approve) {
        toastSuccess(t('tv.signedInOnTv'));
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
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }}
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
                setLookupError(false);
              }}
              placeholder={_copy("copy.713d24d02e26", { defaultValue: "XXXX-XXXX" })}
              placeholderTextColor="#6F7174"
              autoCapitalize="characters"
              autoCorrect={false}
              autoFocus
              maxLength={9}
              className="bg-theme-neutrals-800 border border-theme-neutrals-700 rounded-xl px-4 py-4 text-white text-2xl font-bold"
              style={{ letterSpacing: 6, textAlign: 'center' }}
            />

            {busy && (
              <View className="flex-row items-center justify-center mt-4">
                <ActivityIndicator size="small" color="#9ca3af" />
                <Text className="text-theme-neutrals-500 text-xs ml-2">{t('setProfile.checking')}</Text>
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
                  {t('common.somethingWentWrong')}
                </Text>
                <TouchableOpacity
                  onPress={() => setRetryKey((k) => k + 1)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  className="mt-3 px-5 py-2 rounded-xl border border-theme-neutrals-700"
                >
                  <Text className="text-theme-neutrals-300 text-sm font-semibold">
                    {t('common.retry')}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </ScenePane>
        )}

        {phase === 'confirm' && !!target && (
          <View>
            <View className="rounded-xl overflow-hidden mb-4" style={GLASS_SHADOW}>
              <ThemePanel frost={10.5} className="bg-theme-neutrals-800 border border-theme-neutrals-700 rounded-xl px-4 py-5 items-center">
                <Icon name="Tv" size={32} color="#9ca3af" />
                <Text className="text-white text-lg font-bold mt-3">{target.deviceName}</Text>
                <Text className="text-theme-neutrals-500 text-xs mt-1">
                  {t('tv.wantsToSignIn')}
                </Text>
              </ThemePanel>
            </View>

            {/* Stated plainly, on the step where the decision is made. The
                failure mode for every device-code flow ever built is somebody
                approving a code that arrived by message. */}
            <ThemePanel frost={10.5} className="bg-theme-neutrals-800/60 border border-theme-neutrals-700 rounded-xl px-4 py-3 mb-4">
              <Text className="text-theme-neutrals-300 text-xs leading-5">
                {t('tv.pairWarning')}
              </Text>
            </ThemePanel>

            <TouchableOpacity
              onPress={() => void answer(true)}
              disabled={busy}
              activeOpacity={0.7}
              className="rounded-xl overflow-hidden mb-3"
              style={{ opacity: busy ? 0.5 : 1 }}
            >
              <View className="px-4 py-4 rounded-xl items-center overflow-hidden" style={GLASS_SHADOW}>
                <GlassIndicator borderRadius={12} />
                {busy ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text className="text-white text-sm font-semibold">
                    {t('tv.pairApprove')}
                  </Text>
                )}
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => void answer(false)}
              disabled={busy}
              activeOpacity={0.7}
              className="px-4 py-4 rounded-xl border border-theme-neutrals-700 items-center"
              style={{ opacity: busy ? 0.5 : 1 }}
            >
              <Text className="text-theme-neutrals-300 text-sm font-semibold">
                {t('tv.pairDeny')}
              </Text>
            </TouchableOpacity>
          </View>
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
