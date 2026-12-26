/**
 * Settings → Profile → Badge Museum: the museum's home. Mirrors web's
 * `BadgeMuseumSetting` (src/components/app/settings/BadgeMuseumSetting.tsx).
 *
 * The museum is off by default, so it shows here and nowhere else until "Show
 * Badge Museum on my profile" is switched on. "View my Badge Museum" opens the
 * full museum (earned and locked, with progress) for yourself either way.
 */
import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { SettingsAnchor } from './SettingsAnchor';
import { Divider, SettingsLinkRow, SettingsToggleRow } from './SettingsPrimitives';
import { BadgeMuseumSheet } from '../Profile/BadgeMuseum';
import { useMilestones } from '../../hooks/useMilestones';
import { useUser } from '../../context/AuthContext';
import { AuthService } from '../../services/auth.service';
import { formatCount } from '../../libs/format-count';
import { toastError } from '../../libs/toast';
import { useEarlySupporter } from '../../hooks/useEarlyAccess';
import { getAccountProfile } from '../../services/user.service';
import { useAuthActions } from '../../context/AuthContext';
import { readEarlySupporterPref } from '../../libs/earlySupporterPref';
import BadgeOrderSheet from '../Profile/BadgeOrderSheet';

export default function BadgeMuseumSection() {
  const { t } = useTranslation();
  const user = useUser();
  const queryClient = useQueryClient();
  const address = user?.address || user?.walletAddress;
  const { data, isError } = useMilestones(address, { refreshOnMount: true });
  const [open, setOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  const mutationKey = ['badge-museum-visibility', address?.toLowerCase()];
  const saving = useIsMutating({ mutationKey }) > 0;
  const disabled = saving || isError || typeof data?.hidden !== 'boolean';
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: ({ viewer, show }: { viewer: string; show: boolean }) => AuthService.updateProfile({
      badgeMuseumVisibility: show ? 'public' : 'hidden',
      badgeMuseumViewer: viewer,
    }),
    onError: (error) => toastError(error, t('badgeMuseum.saveFailed')),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['profile-milestones'] }),
  });

  if (!address) return null;

  const toggle = (next: boolean) => {
    if (!disabled && !queryClient.isMutating({ mutationKey })) {
      mutate({ viewer: address, show: next });
    }
  };

  return (
    <SettingsAnchor id="badge-museum">
      <SettingsToggleRow
        icon="Landmark"
        label={t('badgeMuseum.showSetting')}
        value={data?.hidden === false}
        disabled={disabled}
        busy={saving}
        onValueChange={toggle}
      />
      <EarlySupporterRow address={address} username={user?.username ?? null} museumShown={data?.hidden === false} />
      <Divider />
      <SettingsLinkRow
        icon="Eye"
        label={t('badgeMuseum.viewMine')}
        aside={data && data.total > 0 ? (
          <Text
            className="text-theme-neutrals-400 text-sm"
            accessibilityLabel={t('badgeMuseum.summary', { earned: formatCount(data.earned), total: formatCount(data.total) })}
          >
            {formatCount(data.earned)}/{formatCount(data.total)}
          </Text>
        ) : undefined}
        onPress={() => setOpen(true)}
      />
      <Divider />
      {/* Drag the badges by your name into your own order (Requests 0c38db9c). */}
      <SettingsLinkRow icon="Trophy" label={t('badgeOrder.open')} onPress={() => setOrderOpen(true)} />
      {open ? <BadgeMuseumSheet address={address} onClose={() => setOpen(false)} /> : null}
      {orderOpen ? <BadgeOrderSheet visible onClose={() => setOrderOpen(false)} /> : null}
    </SettingsAnchor>
  );
}

/**
 * The Early supporter badge's own switch, only for early supporters. It
 * follows the museum switch until flipped, then keeps its own choice.
 * Same as web's EarlySupporterSwitch.
 */
function EarlySupporterRow({ address, username, museumShown }: { address: string; username: string | null; museumShown: boolean }) {
  const { t } = useTranslation();
  const { patchUser } = useAuthActions();
  const { data: supporter } = useEarlySupporter(address, username);
  const [customs, setCustoms] = useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getAccountProfile(address)
      .then((account) => { if (!cancelled) setCustoms(((account?.customs ?? {}) as Record<string, unknown>)); })
      .catch(() => { if (!cancelled) setCustoms(null); });
    return () => { cancelled = true; };
  }, [address]);
  if (!supporter || supporter.shipped < 1 || !customs) return null;
  const pref = readEarlySupporterPref(customs);
  const value = pref ? pref === 'shown' : museumShown;

  const toggle = async (next: boolean) => {
    if (saving) return;
    setSaving(true);
    // Merged onto what is stored: the server replaces the whole blob.
    const merged: Record<string, string | number | boolean> = {};
    for (const [key, v] of Object.entries(customs)) {
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') merged[key] = v;
    }
    merged.earlySupporterBadge = next ? 'shown' : 'hidden';
    try {
      await AuthService.updateProfile({ customs: JSON.stringify(merged) });
      setCustoms(merged);
      await patchUser({ customs: merged } as any);
    } catch (error) {
      toastError(error, t('badgeMuseum.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Divider />
      <SettingsToggleRow
        icon="Award"
        label={t('badgeMuseum.earlySupporterSetting')}
        value={value}
        disabled={saving}
        busy={saving}
        onValueChange={(next: boolean) => void toggle(next)}
      />
    </>
  );
}
