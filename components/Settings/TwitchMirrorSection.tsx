import React, { useLayoutEffect, useRef, useState } from 'react';
import { View, Text, Linking } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import * as WebBrowser from 'expo-web-browser';
import { useUser } from '../../context/AuthContext';
import { toastError, toastSuccess } from '../../libs/toast';
import { useRtlRows } from '../../libs/rtl-rows';
import { SettingsAnchor } from './SettingsAnchor';
import { SettingsButton, SettingsInfoRow, SettingsToggleRow } from './SettingsPrimitives';
import { TWITCH_REDIRECT, twitchMirror } from '../../services/twitch-mirror.service';

export function TwitchMirrorSection() {
  const { t } = useTranslation();
  const user = useUser() as any;
  const wallet = user?.walletAddress || user?.address;
  const rtl = useRtlRows();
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
  // Invalidate pending browser and status results on sign-out, account switch or unmount.
  const accountVersion = useRef(0);
  useLayoutEffect(() => () => { accountVersion.current += 1; }, [wallet]);

  const connect = async () => {
    if (!wallet) return;
    const version = accountVersion.current;
    const url = await twitchMirror.connect();
    if (version !== accountVersion.current) return;
    const result = await WebBrowser.openAuthSessionAsync(url, TWITCH_REDIRECT);
    if (version !== accountVersion.current) return;
    if (result.type === 'cancel' || result.type === 'dismiss') return;
    if (result.type !== 'success') {
      toastError(null, t('twitchMirror.failed'));
      return;
    }
    // A redirect only tells us the browser returned, not whether Twitch was linked.
    const refreshed = await status.refetch();
    if (version !== accountVersion.current || !refreshed.isSuccess) return;
    if (refreshed.data.connected) toastSuccess(t('twitchMirror.connected'));
    else toastError(null, t('twitchMirror.failed'));
  };
  const state = !data?.connected ? null :
    data.state === 'error' ? 'twitchMirror.error' :
    !data.available ? 'twitchMirror.unavailable' :
    live ? 'twitchMirror.live' :
    data.state === 'starting' ? 'twitchMirror.starting' : data.enabled ? 'twitchMirror.waiting' : 'twitchMirror.disabled';
  const description = failed ? t('twitchMirror.failed') :
    data?.connected ? <>
      <Text className="text-theme-neutrals-300">{data.displayName || data.login}{'\n'}</Text>
      {state ? <Text>{t(state)}</Text> : null}
      {data.lastError ? <Text>{'\n'}{data.lastError}</Text> : null}
    </> :
    undefined;
  const row = {
    icon: 'Twitch' as const,
    label: t('twitchMirror.title'),
    info: [t('twitchMirror.intro'), t('twitchMirror.consent')],
    description,
  };

  // Nothing to connect yet and no way to: no row at all.
  if (data && !data.connected && !data.available && !failed) return null;

  // One row: Connect while there is no channel, then a switch, with the
  // channel and its state under the name. Same as web's TwitchMirrorSettings.
  return <SettingsAnchor id="twitch-mirror">
    {data?.connected ? <>
      <SettingsToggleRow {...row} value={data.enabled} busy={busy} disabled={!data.available && !data.enabled}
        onValueChange={enabled => void action(() => update(() => twitchMirror.enable(enabled)))} />
      <View className={`${rtl ? 'flex-row-reverse pl-4 pr-12' : 'flex-row pr-4 pl-12'} flex-wrap pt-1 pb-2`} style={{ gap: 8 }}>
        {data.postUrl && live ? <SettingsButton label={t('twitchMirror.open')} onPress={() => void Linking.openURL(data.postUrl!)} /> : null}
        {data.enabled && data.state === 'error' ? <SettingsButton label={t('twitchMirror.retry')} disabled={busy || !data.available}
          onPress={() => void action(() => update(() => twitchMirror.enable(true)))} /> : null}
        <SettingsButton label={t('twitchMirror.refresh')} disabled={busy || status.isFetching} onPress={() => void status.refetch()} />
        <SettingsButton label={t('twitchMirror.disconnect')} disabled={busy} onPress={() => void action(() => update(twitchMirror.disconnect))} />
      </View>
    </> : <SettingsInfoRow {...row} right={status.isPending ? null : status.isError ?
      <SettingsButton label={t('twitchMirror.refresh')} disabled={status.isFetching} onPress={() => void status.refetch()} /> :
      <SettingsButton label={t('twitchMirror.connect')} busy={busy} disabled={!data?.available} onPress={() => void action(connect)} />} />}
  </SettingsAnchor>;
}
