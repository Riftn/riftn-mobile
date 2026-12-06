/**
 * Settings → Profile → Badge Museum: the museum's home. Mirrors web's
 * `BadgeMuseumSetting` (src/components/app/settings/BadgeMuseumSetting.tsx).
 *
 * The museum is off by default, so it shows here and nowhere else until "Show
 * Badge Museum on my profile" is switched on. "View my Badge Museum" opens the
 * full museum (earned and locked, with progress) for yourself either way.
 */
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { Divider, SettingsLinkRow, SettingsSection, SettingsToggleRow } from './SettingsPrimitives';
import { BadgeMuseumSheet, MedalPodium } from '../Profile/BadgeMuseum';
import { earnedByRarity, useMilestones } from '../../hooks/useMilestones';
import { useUser } from '../../context/AuthContext';
import { AuthService } from '../../services/auth.service';
import { useAppTheme } from '../../context/ThemeContext';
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
  const { colors } = useAppTheme();
  const queryClient = useQueryClient();
  const address = user?.address || user?.walletAddress;
  const { data, isFetching, isError } = useMilestones(address, { refreshOnMount: true });
  const [open, setOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  const mutationKey = ['badge-museum-visibility', address?.toLowerCase()];
  const saving = useIsMutating({ mutationKey }) > 0;
  const busy = isFetching || saving;
  const disabled = busy || isError || typeof data?.hidden !== 'boolean';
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

  const earned = data ? earnedByRarity(data.milestones) : [];

  return (
    <SettingsSection label={t('badgeMuseum.title')} icon="Landmark" anchor="badge-museum">
      <View className="px-4 py-3.5 flex-row items-center" style={{ gap: 12 }}>
        {/* The section label already says "Badge Museum", so the row leads with the count. */}
        <Text className="flex-1 text-base leading-5 font-medium" style={{ color: colors.foreground }}>
          {data
            ? t('badgeMuseum.summary', { earned: formatCount(data.earned), total: formatCount(data.total) })
            : t('badgeMuseum.loading')}
        </Text>
        {earned.length ? <MedalPodium medals={earned.slice(0, 3)} sizes={[28, 36]} /> : null}
      </View>
      <Divider />
      <SettingsToggleRow
        icon="Eye"
        label={t('badgeMuseum.showSetting')}
        description={t('badgeMuseum.showSettingHint')}
        value={data?.hidden === false}
        disabled={disabled}
        busy={busy}
        onValueChange={toggle}
      />
      <EarlySupporterRow address={address} username={user?.username ?? null} museumShown={data?.hidden === false} />
      <Divider />
      <SettingsLinkRow icon="Landmark" label={t('badgeMuseum.viewMine')} onPress={() => setOpen(true)} />
      <Divider />
      {/* Drag the badges by your name into your own order (Requests 0c38db9c). */}
      <SettingsLinkRow icon="Trophy" label={t('badgeOrder.open')} onPress={() => setOrderOpen(true)} />
      {open ? <BadgeMuseumSheet address={address} onClose={() => setOpen(false)} /> : null}
      {orderOpen ? <BadgeOrderSheet visible onClose={() => setOrderOpen(false)} /> : null}
    </SettingsSection>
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
        description={t('badgeMuseum.earlySupporterSettingHint')}
        value={value}
        disabled={saving}
        busy={saving}
        onValueChange={(next: boolean) => void toggle(next)}
      />
    </>
  );
}
