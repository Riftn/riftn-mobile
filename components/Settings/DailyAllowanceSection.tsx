/** What is left of today's posts on Home and uploads. The server counts, this only shows it. Twin of web's DailyAllowanceSetting. */
import React, { useEffect, useRef, useState } from 'react';
import { Image, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { SettingsInfoRow, SettingsSection } from './SettingsPrimitives';
import { useUser } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { openBadgeShowcase } from '../../libs/badgeShowcase';
import { formatBytes } from '../../libs/badgePerks';
import { formatCount } from '../../libs/format-count';
import { badgeImage } from '../../libs/misc';
import { useRtlRows } from '../../libs/rtl-rows';
import { spanText } from '../../libs/short-span';
import { getPostQuota, type PostQuotaStatus } from '../../services/post-quota.service';

const DAY = 86_400_000;

/** Time until the allowance starts again, at midnight UTC. Asks again once it has. */
function useReset(onReset: () => void) {
  const [now, setNow] = useState(() => Date.now());
  const day = useRef(Math.floor(now / DAY));
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const today = Math.floor(now / DAY);
    if (today === day.current) return;
    day.current = today;
    onReset();
  }, [now, onReset]);
  const minutes = Math.ceil((DAY - (now % DAY)) / 60_000);
  const hour = Math.floor(minutes / 60);
  return hour ? spanText({ hour, minute: minutes % 60 }) : spanText({ minute: minutes });
}

/** The day is counted to the byte: what is left of a full one can be less than one. */
const size = (bytes: number) => (bytes >= 1024 * 1024 ? formatBytes(bytes) : '0 GB');
const within = (value: number, total: number) => Math.max(0, Math.min(total, value));

function Meter({ label, left, total, show }: { label: string; left: number; total: number; show: (value: number) => string }) {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const rtl = useRtlRows();
  const text = t('dailyAllowance.left', { defaultValue: '{{left}} of {{total}} left', left: show(left), total: show(total) });
  return (
    <View className="px-4 py-2" style={{ gap: 8 }} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ text }}>
      <View className={`${rtl ? 'flex-row-reverse' : 'flex-row'} items-center justify-between`} style={{ gap: 12 }}>
        <Text className="flex-shrink text-white text-base leading-5 font-medium">{label}</Text>
        <Text className="text-theme-neutrals-400 text-sm">{text}</Text>
      </View>
      <View style={{ height: 6, borderRadius: 3, overflow: 'hidden', flexDirection: rtl ? 'row-reverse' : 'row', backgroundColor: isLight ? 'hsla(240,8%,7%,0.12)' : 'hsla(0,0%,100%,0.14)' }}>
        <View style={{ width: `${total > 0 ? (left / total) * 100 : 0}%`, height: 6, borderRadius: 3, backgroundColor: isLight ? 'hsla(240,8%,7%,1)' : 'hsla(0,0%,100%,1)' }} />
      </View>
    </View>
  );
}

export default function DailyAllowanceSection() {
  const user = useUser();
  const me = (user?.walletAddress || user?.address || '').toLowerCase();
  const { data, refetch } = useQuery({ queryKey: ['post-quota', 'settings', me], queryFn: getPostQuota, enabled: !!me, staleTime: 15_000 });
  return data ? <Allowance quota={data} onReset={refetch} /> : null;
}

function Allowance({ quota, onReset }: { quota: PostQuotaStatus; onReset: () => void }) {
  const { t } = useTranslation();
  const time = useReset(onReset);
  const badge = useRef<View>(null);
  const art = badgeImage(quota.tier);
  const row = (
    <SettingsInfoRow
      icon={art ? <View ref={badge} collapsable={false}><Image source={art} style={{ width: 20, height: 20 }} resizeMode="contain" /></View> : 'Award'}
      label={quota.tier ?? t('agents.noBadge', 'No badge')}
      right={<Text className="text-theme-neutrals-400 text-sm">{t('dailyAllowance.resets', { defaultValue: 'Resets in {{time}}', time })}</Text>}
    />
  );
  return (
    <SettingsSection label={t('dailyAllowance.title', 'Daily allowance')} anchor="daily-allowance">
      {quota.tier ? (
        <TouchableOpacity activeOpacity={0.7} accessibilityRole="button" onPress={() => openBadgeShowcase(quota.tier, badge.current)}>{row}</TouchableOpacity>
      ) : row}
      <Meter label={quota.tier ? t('dailyAllowance.textPosts', 'Text posts on Home') : t('dailyAllowance.posts', 'Posts on Home')} total={quota.textPostsPerDay} show={formatCount}
        left={within(quota.homePostsRemaining ?? quota.textPostsPerDay - quota.textPostsUsed, quota.textPostsPerDay)} />
      <Meter label={t('dailyAllowance.uploads', 'Uploads and replays')} total={quota.mediaBytesPerDay} show={size}
        left={within(quota.mediaBytesPerDay - quota.mediaBytesUsed, quota.mediaBytesPerDay)} />
      <View style={{ height: 8 }} />
    </SettingsSection>
  );
}
