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
import { Divider, SettingsButton, SettingsInfoRow } from './SettingsPrimitives';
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
const FIELD = 'w-full px-3 py-2.5 rounded-xl border border-white/10 bg-white/5 text-white text-sm';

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
      className={`${primary ? 'px-4 py-2.5 bg-white' : 'px-3 py-2 bg-theme-neutrals-700/60'} rounded-[10px] ${
        disabled || busy ? 'opacity-40' : ''
      }`}
    >
      {busy ? (
        <ActivityIndicator size="small" color={primary ? '#09090B' : '#fff'} />
      ) : (
        <Text className={primary ? 'text-[#09090B] text-sm font-semibold' : 'text-white text-xs font-semibold'}>
          {label}
        </Text>
      )}
    </TouchableOpacity>
  );
}

/** The last answer for each profile, so the rows are right from the first frame. */
const known = new Map<string, LoginMethods | null>();

export function SignInMethodsSection() {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const user = useUser();
  const address = user?.address ?? '';
  // Null until the server answers: the rows stand there without a button.
  const [available, setAvailable] = useState<boolean | null>(known.has(address) || null);
  const [methods, setKnown] = useState<LoginMethods | null>(known.get(address) ?? null);
  const setMethods = (next: LoginMethods | null) => {
    known.set(address, next);
    setKnown(next);
  };
  const [unread, setUnread] = useState(false);
  const [hasEmail, setHasEmail] = useState<boolean | null>(null);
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
    setKnown(known.get(address) ?? null);
    setAvailable(known.has(address) || null);
    void (async () => {
      const on = await loginMethodsEnabled();
      const found = on ? await getLoginMethods().catch(() => undefined) : null;
      if (cancelled) return;
      setUnread(found === undefined);
      if (on && found !== undefined) {
        known.set(address, found);
        setKnown(found);
      }
      setAvailable(on);
    })();
    return () => {
      cancelled = true;
    };
  }, [address]);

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

  if (available === false) return <EmailSignInSection />;

  const active = <Text className="text-theme-neutrals-400 text-sm">{t('settings.signInWays.active')}</Text>;
  // Nothing until both answers are in, and nothing when they could not be read.
  const needsEmail = unread || hasEmail === null ? null : (
    <Text className="text-theme-neutrals-500 text-sm">{t(hasEmail ? 'settings.signInWays.useEmail' : 'settings.signInWays.needsEmail')}</Text>
  );
  const phoneHint = codeSent ? null : phoneEntryHint(typed, digits);
  const phoneReady = isValidNationalDigits(digits);
  const telegram = methods?.telegram;

  return (
    <>
      <SettingsInfoRow
        icon="Phone"
        label={t('settings.signInWays.phone')}
        description={methods?.phone ?? undefined}
        right={!available ? null : !methods ? needsEmail : methods.phone ? active : !phoneOpen ? (
          <SettingsButton label={t('settings.signInWays.add')} onPress={() => setPhoneOpen(true)} />
        ) : null}
      />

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
      <EmailSignInSection onEmail={setHasEmail} />
      <Divider />

      <SettingsInfoRow
        icon={<SvgXml xml={telegramIcon('currentColor')} color="#A6A9AC" width={20} height={20} />}
        label={TELEGRAM_BRAND}
        description={telegram?.name ? `@${telegram.name}` : undefined}
        right={!available ? null : !methods ? needsEmail : telegram && !telegram.removable ? active : (
          <SettingsButton
            label={t(telegram ? 'settings.emailSignInRemove' : 'settings.signInWays.link')}
            onPress={telegram ? removeTelegram : addTelegram}
            busy={busy === 'telegram'}
            disabled={busy !== null}
          />
        )}
      />
    </>
  );
}

export default SignInMethodsSection;
