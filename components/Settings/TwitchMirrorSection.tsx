import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Linking } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import * as WebBrowser from 'expo-web-browser';
import { useUser } from '../../context/AuthContext';
import { toastError } from '../../libs/toast';
import CustomSwitch from '../ui/CustomSwitch';
import { SettingsSection } from './SettingsPrimitives';
import { TWITCH_REDIRECT, twitchMirror } from '../../services/twitch-mirror.service';

export function TwitchMirrorSection() {
  const { t } = useTranslation();
  const user = useUser() as any;
  const wallet = user?.walletAddress || user?.address;
  const [busy, setBusy] = useState(false);
  const status = useQuery({ queryKey: ['twitch-mirror', wallet], queryFn: twitchMirror.status, enabled: !!wallet, staleTime: 10_000 });
  // A failed refresh can leave the previous account and live flag in the query cache.
  const data = status.isError ? undefined : status.data;
  const failed = status.isError || (data && !data.connected && (data.state === 'error' || data.lastError));
  const live = data?.available && data.live && data.state !== 'error';
  const action = async (run: () => Promise<unknown>) => {
    setBusy(true);
    try { await run(); }
    catch (e) { toastError(e, t('twitchMirror.failed')); }
    finally { setBusy(false); }
  };
  const update = async (run: () => Promise<unknown>) => {
    await run();
    await status.refetch();
  };
  const connect = async () => {
    const result = await WebBrowser.openAuthSessionAsync(await twitchMirror.connect(), TWITCH_REDIRECT);
    if (result.type === 'cancel' || result.type === 'dismiss') return;
    if (result.type !== 'success') {
      toastError(null, t('twitchMirror.failed'));
      return;
    }
    // A redirect only tells us the browser returned, not whether Twitch was linked.
    const refreshed = await status.refetch();
    if (refreshed.isSuccess && !refreshed.data.connected) toastError(null, t('twitchMirror.failed'));
  };
  const button = (label: string, run: () => Promise<unknown>, disabled = false) =>
    <TouchableOpacity accessibilityRole="button" disabled={busy || disabled} onPress={() => void action(run)}
      className="rounded-xl border border-theme-neutrals-700 px-3 py-2" style={{ opacity: busy || disabled ? 0.5 : 1 }}>
      <Text className="text-theme-neutrals-100 text-sm">{label}</Text>
    </TouchableOpacity>;

  return <SettingsSection label={t('twitchMirror.title')} icon="Twitch" anchor="twitch-mirror">
    <View className="px-4 py-3 gap-3">
      <Text className="text-theme-neutrals-400 text-sm">{t('twitchMirror.intro')}</Text>
      {status.isPending ? <Text className="text-theme-neutrals-400 text-sm">{t('common.loading')}</Text> : failed ?
        <Text accessibilityRole="alert" className="text-theme-neutrals-400 text-sm">{t('twitchMirror.failed')}</Text> :
        !data?.available ? <Text className="text-theme-neutrals-400 text-sm">{t('twitchMirror.unavailable')}</Text> : null}
      {data?.connected ? <>
        <Text className="text-theme-neutrals-100 text-sm">{data.displayName || data.login}</Text>
        <View className="flex-row items-center justify-between gap-4">
          <Text className="text-theme-neutrals-100 text-sm flex-1">{t('twitchMirror.auto')}</Text>
          <CustomSwitch value={data.enabled} accessibilityLabel={t('twitchMirror.auto')} disabled={busy || (!data.available && !data.enabled)}
            onValueChange={enabled => void action(() => update(() => twitchMirror.enable(enabled)))} />
        </View>
        {(data.available || data.state === 'error') && <Text className="text-theme-neutrals-400 text-sm">{t(data.state === 'error' ? 'twitchMirror.error' : live ? 'twitchMirror.live' :
          data.state === 'starting' ? 'twitchMirror.starting' : data.enabled ? 'twitchMirror.waiting' : 'twitchMirror.disabled')}</Text>}
        {data.lastError ? <Text className="text-theme-neutrals-400 text-sm">{data.lastError}</Text> : null}
        <View className="flex-row flex-wrap gap-2">
          {data.postUrl && live ? button(t('twitchMirror.open'), () => Linking.openURL(data.postUrl!)) : null}
          {data.enabled && data.state === 'error' ? button(t('twitchMirror.retry'), () => update(() => twitchMirror.enable(true)), !data.available) : null}
          {button(t('twitchMirror.disconnect'), () => update(twitchMirror.disconnect))}
        </View>
      </> : <>
        <Text className="text-theme-neutrals-400 text-sm">{t('twitchMirror.consent')}</Text>
        {button(t('twitchMirror.connect'), connect, !data?.available)}
      </>}
      {button(t('twitchMirror.refresh'), () => status.refetch(), status.isFetching)}
    </View>
  </SettingsSection>;
}
