/**
 * Settings > Profile > Ways to sign in: phone, email and Telegram in one list.
 * Link once, sign in with any of them. Mirrors the website's `SignInMethods`.
 *
 * Phone and Telegram join the login this phone is signed in with. A wallet
 * session has none, so those rows say to add an email and sign in with it.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SvgXml } from 'react-native-svg';
import Icon from '../ui/Icon';
import { Divider, SettingsSection } from './SettingsPrimitives';
import { EmailSignInSection } from './EmailSignInSection';
import { telegramIcon } from '../auth/SocialLoginIcons';
import { usePhoneCheck } from '../auth/usePhoneCheck';
import { useUser } from '../../context/AuthContext';
import { isValidNationalDigits, phoneEntryHint, toE164, toNationalDigits } from '../../libs/phone-number';
import { useRtlRows } from '../../libs/rtl-rows';
import { toastError, toastSuccess } from '../../libs/toast';
import {
  getLoginMethods,
  linkPhone,
  linkTelegram,
  loginMethodsEnabled,
  requestLinkCode,
  unlinkTelegram,
  type LoginMethods,
} from '../../services/auth/loginMethods.service';

const TELEGRAM_BRAND = 'Telegram';
const FIELD = 'w-full px-3 py-2.5 rounded-xl bg-theme-neutrals-700/50 text-white text-sm';

interface RowProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  children?: React.ReactNode;
}

function MethodRow({ icon, title, description, children }: RowProps) {
  const rtl = useRtlRows();
  return (
    <View className={`px-4 py-2 ${rtl ? 'flex-row-reverse' : 'flex-row'} items-center`}>
      <View className={`${rtl ? 'ml-3' : 'mr-3'} w-5 h-5 items-center justify-center`}>{icon}</View>
      <View className={rtl ? 'flex-1 ml-2' : 'flex-1 mr-2'}>
        <Text className="text-white text-base leading-5 font-medium">{title}</Text>
        <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">{description}</Text>
      </View>
      {children}
    </View>
  );
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  primary?: boolean;
}

function MethodButton({ label, onPress, busy, disabled, primary }: ButtonProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || busy}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      hitSlop={8}
      className={`${primary ? 'px-4 py-2.5 bg-white' : 'px-3 py-2 bg-theme-neutrals-700/60'} rounded-xl ${
        disabled || busy ? 'opacity-40' : ''
      }`}
    >
      {busy ? (
        <ActivityIndicator size="small" color={primary ? '#09090B' : '#fff'} />
      ) : (
        <Text className={primary ? 'text-[#09090B] text-sm font-medium' : 'text-white text-xs font-medium'}>
          {label}
        </Text>
      )}
    </TouchableOpacity>
  );
}

export function SignInMethodsSection() {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const user = useUser();
  const [available, setAvailable] = useState(false);
  const [methods, setMethods] = useState<LoginMethods | null>(null);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'phone' | 'telegram' | null>(null);
  const { check, widget } = usePhoneCheck();
  const digits = toNationalDigits(typed);

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setMethods(null);
    void (async () => {
      if (!(await loginMethodsEnabled())) return;
      const found = await getLoginMethods().catch(() => null);
      if (cancelled) return;
      setMethods(found);
      setAvailable(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.address]);

  const run = async (which: 'phone' | 'telegram', work: () => Promise<void>) => {
    setBusy(which);
    try {
      await work();
    } catch (e) {
      toastError(e, t('common.somethingWentWrong'));
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const closePhone = () => {
    setPhoneOpen(false);
    setCodeSent(false);
    setCode('');
  };

  const sendCode = () =>
    run('phone', async () => {
      const proof = await check();
      if (!alive.current) return;
      if (!proof) throw new Error(t('loginModal.phoneCheckFailed'));
      await requestLinkCode(toE164(digits), proof);
      if (!alive.current) return;
      setCode('');
      setCodeSent(true);
    });

  const confirmPhone = () =>
    run('phone', async () => {
      const next = await linkPhone(toE164(digits), code);
      if (!alive.current) return;
      setMethods(next);
      setTyped('');
      closePhone();
      toastSuccess(t('settings.signInWays.phoneAdded'));
    });

  const addTelegram = () =>
    run('telegram', async () => {
      const next = await linkTelegram();
      if (!next || !alive.current) return;
      setMethods(next);
      toastSuccess(t('settings.signInWays.telegramAdded'));
    });

  const removeTelegram = () =>
    run('telegram', async () => {
      const next = await unlinkTelegram();
      if (!alive.current) return;
      setMethods(next);
      toastSuccess(t('settings.signInWays.telegramRemoved'));
    });

  if (!available) return <EmailSignInSection />;

  const active = (
    <Text className="text-emerald-400 text-sm font-medium">{t('settings.signInWays.active')}</Text>
  );
  const phoneHint = codeSent ? null : phoneEntryHint(typed, digits);
  const phoneReady = isValidNationalDigits(digits);
  const telegram = methods?.telegram;

  return (
    <SettingsSection label={t('settings.signInWays.title')} icon="Mail" note={t('settings.signInWays.hint')}>
      <MethodRow
        icon={<Icon name="Phone" size={18} color="#A6A9AC" />}
        title={t('settings.signInWays.phone')}
        description={
          methods?.phone ?? t(methods ? 'settings.signInWays.phoneDesc' : 'settings.signInWays.emailFirst')
        }
      >
        {methods?.phone ? active : methods && !phoneOpen ? (
          <MethodButton label={t('settings.signInWays.add')} onPress={() => setPhoneOpen(true)} />
        ) : null}
      </MethodRow>

      {phoneOpen && !methods?.phone ? (
        <View className="px-4 py-3">
          {widget}
          {/* The buttons sit under the field: beside it, longer words ran off small phones. */}
          <View>
            {codeSent ? (
              <TextInput
                key="code"
                value={code}
                onChangeText={(value) => setCode(value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                placeholderTextColor="#52525b"
                accessibilityLabel={t('auth.verificationCode')}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                autoFocus
                editable={busy === null}
                className={`${FIELD} tracking-widest`}
              />
            ) : (
              <TextInput
                key="phone"
                value={typed}
                onChangeText={setTyped}
                placeholder="+1 415 555 2671"
                placeholderTextColor="#52525b"
                accessibilityLabel={t('auth.phoneNumberA11y')}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                autoComplete="tel"
                autoFocus
                editable={busy === null}
                className={FIELD}
              />
            )}
          </View>
          <View className={`mt-2 ${rtl ? 'flex-row-reverse' : 'flex-row'} items-center gap-2`}>
            <MethodButton
              primary
              label={t(codeSent ? 'settings.emailSignInConfirm' : 'settings.emailSignInSend')}
              onPress={codeSent ? confirmPhone : sendCode}
              busy={busy === 'phone'}
              disabled={codeSent ? code.length !== 6 : !phoneReady}
            />
            <MethodButton label={t('common.cancel')} onPress={closePhone} disabled={busy !== null} />
          </View>
          {phoneHint ? (
            <Text className="text-theme-neutrals-500 text-xs mt-2">{t(phoneHint.key, phoneHint.values)}</Text>
          ) : null}
        </View>
      ) : null}

      <Divider />
      <EmailSignInSection bare />
      <Divider />

      <MethodRow
        icon={<SvgXml xml={telegramIcon('currentColor')} color="#A6A9AC" width={18} height={18} />}
        title={TELEGRAM_BRAND}
        description={
          telegram?.name
            ? `@${telegram.name}`
            : t(methods ? 'settings.signInWays.telegramDesc' : 'settings.signInWays.emailFirst')
        }
      >
        {!methods ? null : telegram && !telegram.removable ? active : (
          <MethodButton
            label={t(telegram ? 'settings.emailSignInRemove' : 'settings.signInWays.link')}
            onPress={telegram ? removeTelegram : addTelegram}
            busy={busy === 'telegram'}
            disabled={busy !== null}
          />
        )}
      </MethodRow>
    </SettingsSection>
  );
}

export default SignInMethodsSection;
