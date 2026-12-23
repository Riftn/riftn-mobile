import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
/**
 * Stream key — permanent credentials for OBS, a capture app or a console
 * ======================================================================
 * Settings → Profile. Mirrors web's `StreamKeySettings`
 * (dehubweb src/components/app/settings/StreamKeySettings.tsx).
 *
 * Everything else about going live is minted per broadcast: the path a stream
 * publishes to IS its playbackId, and its key is the credential for that one
 * path. The app is handed both at the moment it needs them and shows them to
 * nobody. An encoder cannot work that way — it is set up once, by hand, often
 * with a controller — so a creator who has to re-key it before every session
 * ends up creating a live post purely to produce a key.
 *
 * The pair here never changes. Set the encoder up once, press its own Start
 * button, and the post is created when the broadcast arrives: bound to one set
 * up in the app in the last couple of hours if there is one, or published on
 * the spot under the default title.
 *
 * The key is the publish credential, so it is masked until tapped and
 * rotatable. Rotating leaves the server address alone — the answer to
 * "somebody has my key" is a new secret, not a new address to re-type as well
 * — and never touches a broadcast already running, which publishes with its
 * own stream's key rather than this one.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { SettingsAnchor } from './SettingsAnchor';
import {
  SettingsButton,
  SettingsFieldLabel,
  SettingsFold,
  SettingsIconButton,
  SettingsInfoRow,
} from './SettingsPrimitives';
import { copyToClipboard } from '../../libs';
import { toastError, toastSuccess } from '../../libs/toast';
import { encoderKeyService, type EncoderCredentials } from '../../services/encoder-key.service';

const VALUE = 'flex-1 px-3 py-2.5 rounded-xl bg-theme-neutrals-700/50 text-white text-xs';

export function StreamKeySection() {
  const { t } = useTranslation();
  const alive = useRef(true);

  // `undefined` while it loads, so the panel does not flash "not available" at
  // a creator who has perfectly good credentials.
  const [credentials, setCredentials] = useState<EncoderCredentials | undefined | null>(undefined);
  const [title, setTitle] = useSurfaceDraft("components/Settings/StreamKeySection.tsx:title", '');
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    alive.current = true;
    encoderKeyService
      .get()
      .then(next => {
        if (!alive.current) return;
        setCredentials(next);
        setTitle.initialize(next.defaultTitle);
      })
      .catch(() => alive.current && setCredentials(null));
    return () => {
      alive.current = false;
    };
  }, [setTitle]);

  const copy = useCallback(
    async (value: string, message: string) => {
      if (!value) return;
      await copyToClipboard(value);
      toastSuccess(message);
    },
    [],
  );

  const rotate = useCallback(() => {
    // A permanent credential that cannot be revoked is a liability, and a
    // rotation silently breaks every encoder it was pasted into — so it is
    // confirmed rather than one tap away from a misplaced thumb.
    Alert.alert(
      t('settings.streamKey.rotate', 'Reset stream key'),
      t(
        'settings.streamKey.rotateConfirm',
        'Issue a new stream key? Every encoder using the old one will stop working until you paste the new key in.',
      ),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('settings.streamKey.rotate', 'Reset stream key'),
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              const next = await encoderKeyService.rotate();
              if (!alive.current) return;
              setCredentials(next);
              setRevealed(true);
              toastSuccess(t('settings.streamKey.rotated', 'New stream key issued'));
            } catch (e) {
              toastError(e, t('settings.streamKey.rotateFailed', 'Could not issue a new key'));
            } finally {
              if (alive.current) setBusy(false);
            }
          },
        },
      ],
    );
  }, [t]);

  const saveTitle = useCallback(async () => {
    if (!credentials || title === credentials.defaultTitle) return;
    setBusy(true);
    try {
      const next = await encoderKeyService.setDefaultTitle(title);
      if (!alive.current) return;
      setCredentials(next);
      setTitle(next.defaultTitle);
      toastSuccess(t('settings.streamKey.titleSaved', 'Saved'));
    } catch (e) {
      toastError(e, t('settings.streamKey.titleFailed', 'Could not save the title'));
    } finally {
      if (alive.current) setBusy(false);
    }
  }, [credentials, title, t, setTitle]);

  const loading = credentials === undefined;
  const unavailable = !loading && (!credentials?.server || !credentials?.streamKey);

  const heading = t('settings.streamKey.section', 'Stream key');
  if (loading || unavailable || !credentials) {
    return (
      <SettingsAnchor id="stream-key">
        <SettingsInfoRow
          icon="Radio"
          label={heading}
          description={loading ? t('common.loading') : t(
            'settings.streamKey.unavailable',
            'Streaming from an encoder is not available on your account right now.',
          )}
        />
      </SettingsAnchor>
    );
  }

  return (
    <SettingsFold
      icon="Radio"
      label={heading}
      anchor="stream-key"
      info={t(
        'settings.streamKey.blurb',
        'Paste these into OBS, your capture app or your console once. They never change — press Start in your encoder and Riftn creates the live post for you.',
      )}
    >
      <View>
        <SettingsFieldLabel label={t('settings.streamKey.server', 'Server')} />
        <View className="flex-row items-center" style={{ gap: 8 }}>
          <Text selectable numberOfLines={1} className={VALUE}>
            {credentials.server}
          </Text>
          <SettingsIconButton
            icon="Copy"
            label={t('settings.streamKey.copyServer')}
            onPress={() => copy(credentials.server, t('settings.streamKey.serverCopied', 'Server copied'))}
          />
        </View>
      </View>

      <View>
        <SettingsFieldLabel
          label={t('settings.streamKey.key', 'Stream key')}
          info={t(
            'settings.streamKey.keyWarning',
            'Anyone holding this key can broadcast as you. Never show it on stream.',
          )}
        />
        <View className="flex-row items-center" style={{ gap: 8 }}>
          <Text selectable={revealed} numberOfLines={1} className={VALUE}>
            {revealed ? credentials.streamKey : '•'.repeat(24)}
          </Text>
          <SettingsIconButton
            icon={revealed ? 'EyeOff' : 'Eye'}
            label={revealed ? t('settings.streamKey.hide') : t('settings.streamKey.reveal')}
            onPress={() => setRevealed(v => !v)}
          />
          <SettingsIconButton
            icon="Copy"
            label={t('settings.streamKey.copyKey')}
            onPress={() => copy(credentials.streamKey, t('settings.streamKey.keyCopied', 'Stream key copied'))}
          />
        </View>
      </View>

      <View>
        <SettingsFieldLabel
          label={t('settings.streamKey.defaultTitle', 'Default stream title')}
          info={t(
            'settings.streamKey.defaultTitleHint',
            'Used when you go live from an encoder without setting a post up first.',
          )}
        />
        {/* Saves when you leave the field, like the rest of the profile. */}
        <TextInput
          value={title}
          onChangeText={setTitle}
          onBlur={saveTitle}
          returnKeyType="done"
          maxLength={120}
          editable={!busy}
          placeholder={t(
            'settings.streamKey.defaultTitlePlaceholder',
            'What your encoder streams are called',
          )}
          placeholderTextColor="#71717a"
          className="px-3 py-2.5 rounded-xl bg-theme-neutrals-700/50 text-white text-sm"
        />
      </View>

      <View className="flex-row">
        <SettingsButton
          label={t('settings.streamKey.rotate', 'Reset stream key')}
          onPress={rotate}
          busy={busy}
        />
      </View>
    </SettingsFold>
  );
}

export default StreamKeySection;
