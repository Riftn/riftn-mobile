import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthService } from '../../services/auth.service';
import { getAccountProfile } from '../../services/user.service';
import { useAuthActions } from '../../context/AuthContext';
import { toastError } from '../../libs/toast';
import { SettingsAnchor } from './SettingsAnchor';
import { SettingsToggleRow } from './SettingsPrimitives';

const readCustoms = async (address: string) => ((await getAccountProfile(address))?.customs ?? {}) as Record<string, unknown>;

/**
 * Settings > Notifications: reminders an event's host sends. Kept with the
 * account (`customs.eventReminders`), because the server is what sends them.
 */
export function EventRemindersRow({ address }: { address: string }) {
  const { t } = useTranslation();
  const { patchUser } = useAuthActions();
  const [on, setOn] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let gone = false;
    setOn(null);
    readCustoms(address).then((customs) => { if (!gone) setOn(customs.eventReminders !== 'off'); }).catch(() => {});
    return () => { gone = true; };
  }, [address]);

  const save = async (next: boolean) => {
    setOn(next);
    setSaving(true);
    try {
      // Merged onto what is stored now: the server replaces the whole blob.
      const merged: Record<string, string | number | boolean> = {};
      for (const [key, value] of Object.entries(await readCustoms(address))) {
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') merged[key] = value;
      }
      merged.eventReminders = next ? 'on' : 'off';
      await AuthService.updateProfile({ customs: JSON.stringify(merged) });
      await patchUser({ customs: merged } as any);
    } catch (error) {
      setOn(!next);
      toastError(error, t('settings.failedUpdateProfile'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsAnchor id="notify-event-reminders">
      <SettingsToggleRow icon="Calendar" label={t('settings.eventReminders', { defaultValue: 'Event reminders' })} value={on !== false} onValueChange={save} disabled={on === null || saving} />
    </SettingsAnchor>
  );
}
