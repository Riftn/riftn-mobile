import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
/**
 * Unlocking text notifications: deposit, then prove the number.
 * ============================================================
 * Two steps, in that order, and the order is the whole design.
 *
 * Sending a verification code costs a real SMS fragment. If the number came
 * first, anybody could spend the platform's prepaid balance one code at a time
 * without ever paying for anything. Taking the deposit first means the
 * verification text is bought and paid for before it is sent, and the code
 * doubles as proof that the route works before the reader is promised messages
 * on it.
 *
 * The deposit comes out of the Tokens balance. The server reads the amount off
 * its own receipt, never from the client, and crediting is safe to repeat.
 * Mirrors web's `SmsNotificationsDialog`.
 */

import { appLocale } from '../../libs/date.util';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import GlassModal from '../ui/GlassModal';
import Icon from '../ui/Icon';
import { useUser } from '../../context/AuthContext';
import { APP_TOKENS_QUERY_KEY } from '../../hooks/useAppTokens';
import { payRiftn, toastTokensShort } from '../../libs/riftn-pay';
import { toastError, toastSuccess } from '../../libs/toast';
import {
  smsNotificationsService,
  type SmsNotificationStatus,
  type SmsQuote,
} from '../../services/sms-notifications.service';
import { tokenSheet } from "../common/StorefrontGate";

interface SmsNotificationsSheetProps {
  visible: boolean;
  onClose: () => void;
  status: SmsNotificationStatus | null;
  /** Re-read the status after anything that changes it. */
  onChanged: () => void;
}

// toLocaleString builds a new Intl.NumberFormat on every call, and this runs
// for every price on the sheet on each render (closed or open). One per language.
let nfCache: { locale: string | undefined; format: Intl.NumberFormat | null } | undefined;
const nf = (value: number) => {
  const locale = appLocale();
  if (!nfCache || nfCache.locale !== locale) {
    let format: Intl.NumberFormat | null = null;
    try { format = new Intl.NumberFormat(locale); } catch { /* fall back below */ }
    nfCache = { locale, format };
  }
  return typeof value === 'number' && nfCache.format ? nfCache.format.format(value) : value.toLocaleString(locale);
};

function SmsNotificationsSheet({
  visible,
  onClose,
  status,
  onChanged,
}: SmsNotificationsSheetProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const user = useUser();
  const wallet = user?.walletAddress || user?.address;

  const [phone, setPhone] = useSurfaceDraft("components/Settings/SmsNotificationsSheet.tsx:phone", '');
  const [code, setCode] = useState('');
  const [quote, setQuote] = useState<SmsQuote | null>(null);
  const [busy, setBusy] = useState<'deposit' | 'code' | 'verify' | 'remove' | null>(null);

  useEffect(() => {
    if (visible) return;
    setCode('');
    setBusy(null);
  }, [visible]);

  // Priced as the number is typed: the price depends on where the number is,
  // and somebody outside the cheap band should find that out before they pay
  // rather than when the balance runs down three times faster than expected.
  useEffect(() => {
    const trimmed = phone.trim();
    if (!visible || !/^\+?[0-9][0-9\s()-]{6,}$/.test(trimmed)) {
      setQuote(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      smsNotificationsService
        .quote(trimmed)
        .then(result => live && setQuote(result))
        .catch(() => live && setQuote(null));
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [phone, visible]);

  async function deposit() {
    if (!status || !wallet) return toastError(t('settings.smsUnavailable'));
    setBusy('deposit');
    try {
      // Remembered until it is credited, so pressing again after a lost answer
      // finishes this top-up instead of paying for another.
      const payment = await payRiftn({ wallet, purpose: 'sms', item: 'deposit', amount: status.minDepositDhb });
      await smsNotificationsService.claimDeposit(payment.txHash, payment.chainId);
      payment.done();
      toastSuccess(t('settings.smsUnlocked'));
      void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
      onChanged();
    } catch (error: any) {
      if (!toastTokensShort(error)) toastError(error, t('settings.smsUnavailable'));
    } finally {
      setBusy(null);
    }
  }

  async function sendCode() {
    setBusy('code');
    try {
      const result = await smsNotificationsService.requestPhoneCode(phone.trim());
      toastSuccess(t('settings.smsCodeSent', { price: nf(result.priceDhb) }));
      onChanged();
    } catch (error: any) {
      toastError(error?.message || t('settings.smsCodeFailed'));
    } finally {
      setBusy(null);
    }
  }

  async function verify() {
    setBusy('verify');
    try {
      await smsNotificationsService.verifyPhoneCode(code);
      toastSuccess(t('settings.smsNumberVerified'));
      setCode('');
      onChanged();
      onClose();
    } catch (error: any) {
      toastError(error?.message || t('settings.smsVerifyFailed'));
    } finally {
      setBusy(null);
    }
  }

  async function removeNumber() {
    setBusy('remove');
    try {
      await smsNotificationsService.removePhone();
      toastSuccess(t('settings.smsNumberRemoved'));
      onChanged();
    } catch (error: any) {
      toastError(error?.message || t('settings.smsRemoveFailed'));
    } finally {
      setBusy(null);
    }
  }

  const working = busy !== null;

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom"
      scrollable dismissible={!working}>
      <View className="px-5 pt-5 pb-2">
        <View className="flex-row items-center mb-1">
          <Icon name="MessageSquare" size={18} color="#fff" />
          <Text className="text-white text-base font-semibold ml-2">
            {t('settings.smsNotifications')}
          </Text>
        </View>
        <Text className="text-theme-neutrals-500 text-xs mb-4">{t('settings.smsDialogIntro')}</Text>

        {!status?.available && (
          <Text className="text-theme-neutrals-400 text-sm">{t('settings.smsUnavailable')}</Text>
        )}

        {status?.available && !status.unlocked && (
          <View>
            <View className="bg-theme-neutrals-800 border border-theme-neutrals-700 rounded-xl p-4 mb-4">
              <Text className="text-white text-sm">
                {t('settings.smsUnlockPrice', {
                  dhb: nf(status.minDepositDhb),
                  usd: status.minDepositUsd,
                })}
              </Text>
              <Text className="text-theme-neutrals-500 text-xs mt-1">
                {t('settings.smsUnlockExplainer')}
              </Text>
            </View>

            <PriceList status={status} />

            <TouchableOpacity
              className="bg-white rounded-xl py-3.5 items-center mt-4"
              disabled={working}
              onPress={deposit}
            >
              {working ? (
                <ActivityIndicator color="#000" />
              ) : (
                <Text className="text-black text-sm font-semibold">
                  {t('settings.smsDepositAction', { dhb: nf(status.minDepositDhb) })}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {status?.available && status.unlocked && (
          <View>
            <View className="bg-theme-neutrals-800 border border-theme-neutrals-700 rounded-xl p-4 mb-4">
              <Text className="text-white text-sm">
                {t('settings.smsBalance', {
                  dhb: nf(status.balanceDhb),
                  usd: status.balanceUsd.toFixed(2),
                })}
              </Text>
              {status.messagesRemaining !== null && (
                <Text className="text-theme-neutrals-500 text-xs mt-1">
                  {t('settings.smsBalanceMessages', { count: status.messagesRemaining })}
                </Text>
              )}
              <TouchableOpacity
                className="border border-theme-neutrals-700 rounded-xl py-2.5 items-center mt-3"
                disabled={working}
                onPress={deposit}
              >
                <Text className="text-white text-xs font-medium">
                  {t('settings.smsTopUp', { dhb: nf(status.minDepositDhb) })}
                </Text>
              </TouchableOpacity>
            </View>

            {status.phoneVerified ? (
              <View className="flex-row items-center justify-between">
                <View>
                  <Text className="text-theme-neutrals-500 text-xs">
                    {t('settings.smsNumberLabel')}
                  </Text>
                  <Text className="text-white text-sm mt-0.5">{status.phone}</Text>
                </View>
                <TouchableOpacity disabled={working} onPress={removeNumber} hitSlop={10}>
                  <Text className="text-theme-neutrals-400 text-sm">
                    {t('settings.smsRemoveNumber')}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View>
                <Text className="text-theme-neutrals-500 text-xs mb-1.5">
                  {t('settings.smsNumberLabel')}
                </Text>
                <View className="flex-row gap-2">
                  <TextInput
                    className="flex-1 bg-theme-neutrals-800 border border-theme-neutrals-700 rounded-xl px-3 text-white"
                    style={{ height: 44, fontSize: 16 }}
                    placeholder="+447700900123"
                    placeholderTextColor="#6b7280"
                    keyboardType="phone-pad"
                    value={phone}
                    onChangeText={setPhone}
                  />
                  <TouchableOpacity
                    className="bg-white rounded-xl px-4 items-center justify-center"
                    disabled={working || !phone.trim() || !!quote?.blocked}
                    onPress={sendCode}
                  >
                    <Text className="text-black text-sm font-semibold">
                      {t('settings.smsSendCode')}
                    </Text>
                  </TouchableOpacity>
                </View>

                {quote?.blocked ? (
                  <Text className="text-amber-400 text-xs mt-2">
                    {t('settings.smsCountryBlocked')}
                  </Text>
                ) : quote ? (
                  <Text className="text-theme-neutrals-500 text-xs mt-2">
                    {t('settings.smsPricePerMessage', {
                      dhb: nf(quote.priceDhb),
                      usd: quote.priceUsd.toFixed(2),
                    })}
                  </Text>
                ) : null}

                {!!status.pendingPhone && (
                  <View className="mt-4">
                    <Text className="text-theme-neutrals-500 text-xs mb-1.5">
                      {t('settings.smsCodeLabel', { phone: status.pendingPhone })}
                    </Text>
                    <View className="flex-row gap-2">
                      <TextInput
                        className="flex-1 bg-theme-neutrals-800 border border-theme-neutrals-700 rounded-xl px-3 text-white"
                        style={{ height: 44, fontSize: 16 }}
                        placeholder="123456"
                        placeholderTextColor="#6b7280"
                        keyboardType="number-pad"
                        textContentType="oneTimeCode"
                        autoComplete="sms-otp"
                        maxLength={6}
                        value={code}
                        onChangeText={setCode}
                      />
                      <TouchableOpacity
                        className="bg-white rounded-xl px-4 items-center justify-center"
                        disabled={working || code.length < 4}
                        onPress={verify}
                      >
                        <Text className="text-black text-sm font-semibold">
                          {t('settings.smsVerify')}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            )}
          </View>
        )}
      </View>
    </GlassModal>
  );
}

/**
 * What a message costs, by where it is going.
 *
 * Shown before the deposit rather than after: a reader outside the cheap band
 * is buying a third as many messages for the same money and should know that
 * before they pay.
 */
function PriceList({ status }: { status: SmsNotificationStatus }) {
  const { t } = useTranslation();
  if (!status.prices?.length) return null;

  return (
    <View>
      <Text className="text-theme-neutrals-500 text-[11px] uppercase tracking-widest font-semibold mb-2">
        {t('settings.smsPricesHeading')}
      </Text>
      {status.prices.map(band => (
        <View key={band.band} className="flex-row items-center justify-between py-1">
          <Text className="text-theme-neutrals-300 text-sm">
            {t(`settings.smsBand.${band.band}`, band.band)}
          </Text>
          <Text className="text-theme-neutrals-500 text-sm">
            {t('settings.smsPricePerMessage', {
              dhb: nf(band.priceDhb),
              usd: band.priceUsd.toFixed(2),
            })}
          </Text>
        </View>
      ))}
    </View>
  );
}

export default tokenSheet(SmsNotificationsSheet, (p) => ({ visible: p.visible, onClose: p.onClose, path: "/app/settings?highlight=sms-notifications" }));
