/**
 * Connected apps — the Mastodon apps (Ivory, Tusky, Elk…) this account signed
 * in to through dehub.io/oauth/authorize. Settings → Profile. Mirrors web's
 * `ConnectedAppsSetting`
 * (dehubweb src/components/app/settings/ConnectedAppsSetting.tsx).
 *
 * Signing in happens in the browser — the app hands off to dehub.io, which is
 * not one of this app's universal-link paths — so the only part here is the
 * list, and removing an app, which revokes its tokens at once.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SettingsAnchor } from './SettingsAnchor';
import { SettingsButton, SettingsInfoRow } from './SettingsPrimitives';
import { RTL_ALIGN, useRtlRows } from '../../libs/rtl-rows';
import { toastError, toastSuccess } from '../../libs/toast';
import { getConnectedApps, removeConnectedApp, type ConnectedApp } from '../../services/mastodon-apps.service';

export default function ConnectedAppsSection() {
  const { t, i18n } = useTranslation();
  const [apps, setApps] = useState<ConnectedApp[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const rtl = useRtlRows();

  const load = useCallback(() => {
    getConnectedApps()
      .then(setApps)
      .catch(() => setApps([]));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async (clientId: string) => {
    setBusy(clientId);
    try {
      await removeConnectedApp(clientId);
      setApps((current) => (current || []).filter((app) => app.clientId !== clientId));
      toastSuccess(t('mastodonApps.removed'));
    } catch {
      toastError(t('mastodonApps.failed'));
    } finally {
      setBusy(null);
    }
  };

  const when = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString(i18n.language?.replace('_', '-'), { year: 'numeric', month: 'short', day: 'numeric' }) : '';

  // Only people who have actually signed a Mastodon app in see this section.
  // Everyone else (nearly everyone) gets nothing, not an empty card.
  if (!apps || apps.length === 0) return null;

  return (
    <SettingsAnchor id="connected-apps">
      <SettingsInfoRow icon="LayoutGrid" label={t('mastodonApps.connectedTitle')} info={t('mastodonApps.connectedDescription')} />
      {apps.map((app) => (
        <View
          key={app.clientId}
          className={`${rtl ? 'pl-4 pr-12 flex-row-reverse' : 'pr-4 pl-12 flex-row'} py-1.5 items-center`}
          style={{ gap: 8 }}
          testID="connected-app-row"
        >
          <View className="flex-1">
            <Text numberOfLines={1} className="text-white text-sm font-medium" style={rtl ? RTL_ALIGN : undefined}>
              {app.name}
            </Text>
            {app.lastUsedAt ? (
              <Text className="text-theme-neutrals-500 text-[13px] mt-0.5" style={rtl ? RTL_ALIGN : undefined}>
                {t('mastodonApps.lastUsed', { date: when(app.lastUsedAt) })}
              </Text>
            ) : null}
          </View>
          <SettingsButton
            label={t('mastodonApps.remove')}
            onPress={() => void remove(app.clientId)}
            disabled={busy === app.clientId}
          />
        </View>
      ))}
    </SettingsAnchor>
  );
}
