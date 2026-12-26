import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { KitButton, PageEmpty, PageSection } from '../components/page/PageKit';
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../components/ScreenHeader';
import Icon from '../components/ui/Icon';
import LoadErrorState from '../components/ui/LoadErrorState';
import { useGateToHome } from '../hooks/useGateToHome';
import { useAuthState } from '../context/AuthContext';
import { toastSuccess, toastError } from '../libs';
import {
  fetchSessions,
  revokeSession,
  revokeOtherSessions,
  type Session,
} from '../services/session.service';
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

function formatRelativeTime(iso: string, t: TFunction): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return '';
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return t('commandCentre.time.justNow');
  if (mins < 60) return t('commandCentre.time.minutes', { count: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t('commandCentre.time.hours', { count: hours });
  const days = Math.floor(hours / 24);
  if (days < 30) return t('commandCentre.time.days', { count: days });
  const months = Math.floor(days / 30);
  return t('commandCentre.time.months', { count: months });
}

function getPlatformIcon(platform: Session['platform']): 'Smartphone' | 'Monitor' | 'Globe' {
  if (platform === 'ios' || platform === 'android') return 'Smartphone';
  return 'Globe';
}

function getDeviceLabel(session: Session, t: TFunction): string {
  if (session.deviceName) return session.deviceName;
  if (session.platform === 'ios') return 'iPhone';
  if (session.platform === 'android') return t('sessions.androidDevice');
  return t('sessions.webBrowser');
}

function getSubtitle(session: Session, t: TFunction): string {
  const parts: string[] = [];
  if (session.platform === 'ios') parts.push('iOS');
  else if (session.platform === 'android') parts.push('Android');
  else parts.push(t("copy.2975104784a4", { defaultValue: "Web" }));
  if (session.osVersion) parts[0] += ` ${session.osVersion}`;
  if (session.appVersion) parts.push(`Riftn ${session.appVersion}`);
  return parts.join(' · ');
}

const SessionCard = React.memo<{
  session: Session;
  onRevoke: (deviceId: string) => void;
  revoking: string | null;
}>(({ session, onRevoke, revoking }) => {
  const { t } = useTranslation();
  const isRevoking = revoking === session.deviceId;

  const handleRevoke = useCallback(() => {
    Alert.alert(
      t('sessions.logOutDeviceTitle'),
      t('sessions.logOutDeviceBody', { device: getDeviceLabel(session, t) }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('sessions.logOut'),
          style: 'destructive',
          onPress: () => onRevoke(session.deviceId),
        },
      ],
    );
  }, [session, onRevoke, t]);

  return (
    <View className="py-3">
        <View className="flex-row items-center">
          <View className="mr-3">
            <Icon name={getPlatformIcon(session.platform)} size={22} color="#9ca3af" />
          </View>
          <View className="flex-1 mr-2">
            <View className="flex-row items-center">
              <Text className="text-white text-sm font-semibold" numberOfLines={1}>
                {getDeviceLabel(session, t)}
              </Text>
              {session.current && (
                <View className="ml-2 bg-white/10 px-2 py-0.5 rounded-full">
                  <Text className="text-theme-neutrals-200 text-[11px] font-bold">{t('sessions.thisDevice')}</Text>
                </View>
              )}
            </View>
            <Text className="text-theme-neutrals-500 text-xs mt-0.5">
              {[getSubtitle(session, t), formatRelativeTime(session.lastActiveAt, t), session.ip].filter(Boolean).join(' · ')}
            </Text>
          </View>
          {!session.current && (
            <TouchableOpacity
              onPress={handleRevoke}
              disabled={isRevoking}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('settings.logOut')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: isRevoking ? 0.5 : 1 }}
            >
              {isRevoking ? (
                <ActivityIndicator size="small" color="#F4F4F5" />
              ) : (
                <Icon name="LogOut" size={18} color="#F4F4F5" />
              )}
            </TouchableOpacity>
          )}
        </View>
    </View>
  );
});

export default function ActiveSessionsScreen() {
  const { t } = useTranslation();
  const { isSignedIn, needsUsername } = useAuthState();
  useGateToHome(isSignedIn && !needsUsername);

  const insets = useSafeAreaInsets();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);
  // A failed fetch leaves `sessions` empty, and an empty list on this screen
  // reads as "nothing is signed in", including the phone in your hand.
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await fetchSessions();
      setSessions(data);
      setLoadError(false);
    } catch (e) {
      setLoadError(true);
      toastError(e, t('sessions.loadFailed'));
    }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const handleRevoke = useCallback(async (deviceId: string) => {
    setRevoking(deviceId);
    try {
      await revokeSession(deviceId);
      setSessions((prev) => prev.filter((s) => s.deviceId !== deviceId));
      toastSuccess(t('sessions.loggedOut'));
    } catch (e) {
      toastError(e, t('sessions.logOutFailed'));
    } finally {
      setRevoking(null);
    }
  }, []);

  const handleRevokeAll = useCallback(() => {
    const otherCount = sessions.filter((s) => !s.current).length;
    if (otherCount === 0) return;

    Alert.alert(
      t('sessions.logOutAllTitle'),
      t('sessions.logOutAllBody', { count: otherCount }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('sessions.logOutAll'),
          style: 'destructive',
          onPress: async () => {
            setRevokingAll(true);
            try {
              const count = await revokeOtherSessions();
              setSessions((prev) => prev.filter((s) => s.current));
              toastSuccess(t('sessions.devicesLoggedOut', { count }));
            } catch (e) {
              toastError(e, t('sessions.logOutAllFailed'));
            } finally {
              setRevokingAll(false);
            }
          },
        },
      ],
    );
  }, [sessions]);

  const otherCount = sessions.filter((s) => !s.current).length;

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <ScreenHeader title={t("settings.activeSessions")} canGoBack />
      {loading ? (
        <PageContentSkeleton count={4} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
          refreshControl={
            <DeHubRefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor="#F4F4F5"
            />
          }
        >
          {sessions.length === 0 ? (
            loadError ? (
              <LoadErrorState message={t('sessions.loadFailed')} onRetry={handleRefresh} />
            ) : (
              <PageEmpty icon="settings" title={t("sessions.noActive")} />
            )
          ) : (
            <PageSection>
              <Text className="text-theme-neutrals-400 text-sm">{t('sessions.explainer')}</Text>
              {sessions.map((session) => (
                <SessionCard key={session.deviceId} session={session} onRevoke={handleRevoke} revoking={revoking} />
              ))}
              {otherCount > 0 && (
                <KitButton
                  label={t('sessions.logOutAllButton')}
                  onPress={handleRevokeAll}
                  disabled={revokingAll}
                  style={{ marginTop: 8 }}
                />
              )}
            </PageSection>
          )}
        </ScrollView>
      )}
      <DeHubRefreshMark refreshing={refreshing} />
    </View>
  );
}
