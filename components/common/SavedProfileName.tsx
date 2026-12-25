import React from 'react';
import { Text, View, type TextStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getBadgeUrlFor } from '../../libs/misc';
import NameBadge from './NameBadge';
import { useAccountBadge } from '../../hooks/useAccountBadge';
import { truncateAddress } from '../../libs/strings.util';
import type { StoredProfile } from '../../libs/profiles';

export default function SavedProfileName({ profile, rows, className, style, fontSize = 14, alignEnd = false }: {
  profile: StoredProfile;
  /** Sit at the right end of the line (rows flipped for Arabic). */
  alignEnd?: boolean;
  rows: readonly StoredProfile[];
  className?: string;
  style?: TextStyle;
  /** The name's font size. */
  fontSize?: number;
}) {
  const { t } = useTranslation();
  // Two Google accounts can carry the same saved name and handle. Keep
  // both selectable and distinguish them even if their photos match.
  const label = profile.name || profile.username || t('nav.profile');
  const ambiguous = rows.some(other =>
    other.id !== profile.id &&
    (other.username ?? '').trim().toLowerCase() === (profile.username ?? '').trim().toLowerCase() &&
    (other.name || other.username || t('nav.profile')).trim().toLowerCase() === label.trim().toLowerCase(),
  );
  const address = profile.team?.actor || profile.address;
  const lookedUpBadge = useAccountBadge(profile.hideBadgeAndBalance === undefined ? profile.address : undefined);
  const badge = profile.hideBadgeAndBalance === false ? getBadgeUrlFor(profile) : lookedUpBadge;
  return (
    <View className={`flex-row items-center gap-1 ${alignEnd ? 'justify-end' : ''}`}>
      <Text className={className} style={[{ flexShrink: 1 }, style]} numberOfLines={1}>
        {label}
      </Text>
      <NameBadge address={address} badge={badge} size={fontSize} lineHeight={20} rowGap={4} />
      {ambiguous && (
        <Text className="text-xs text-theme-neutrals-500" numberOfLines={1}>{truncateAddress(address)}</Text>
      )}
    </View>
  );
}
