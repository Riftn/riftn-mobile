/**
 * Fediverse — the address Mastodon (and every other ActivityPub app) can
 * follow this account at: @username@riftn.com. Settings → Profile. Mirrors
 * web's `FediverseHandleSetting`
 * (dehubweb src/components/app/settings/FediverseHandleSetting.tsx).
 *
 * The federation itself is server-side (dehub-stream-backend src/activitypub);
 * private accounts and accounts without a username are not federated, so
 * those get a line saying why instead of an address.
 */
import React from 'react';
import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SettingsAnchor } from './SettingsAnchor';
import { SettingsButton, SettingsInfoRow } from './SettingsPrimitives';
import { copyToClipboard } from '../../libs';
import { toastSuccess } from '../../libs/toast';
import { useUser } from '../../context/AuthContext';

export default function FediverseHandleSection() {
  const { t } = useTranslation();
  const user = useUser();
  const username = String(user?.username || '').replace(/^@/, '');
  const handle = username ? `@${username}@riftn.com` : '';

  const copy = () => {
    copyToClipboard(handle);
    toastSuccess(t('fediverse.copied'));
  };

  return (
    <SettingsAnchor id="fediverse">
      <SettingsInfoRow
        icon="Globe"
        label={t('fediverse.title')}
        info={t('fediverse.description')}
        description={
          !username ? t('fediverse.noUsername') : user?.isPrivate ? t('fediverse.privateNote') : (
            <Text selectable testID="fediverse-handle">{handle}</Text>
          )
        }
        right={username && !user?.isPrivate ? <SettingsButton label={t('fediverse.copy')} onPress={copy} /> : null}
      />
    </SettingsAnchor>
  );
}
