import { invalidateNotificationSnapshot } from '../libs/notifications-cache';
import { appLocale } from '../libs/date.util';
import React, { useState, useEffect, useCallback, useMemo, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ScreenNames } from '../navigation/ScreenNames';
import {
  AppState,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Linking,
  Platform,
} from 'react-native';
import { useFlatStyles } from '../components/page/openPage';
import { DeHubLoader } from '../components/DeHubLoader';
import ScreenHeader from '../components/ScreenHeader';
import {
  SettingsAnchor,
  SettingsScrollView,
} from '../components/Settings/SettingsAnchor';
import Icon, { type IconName } from '../components/ui/Icon';
import CustomSwitch from '../components/ui/CustomSwitch';
import { setShowMessagesCount, setShowNotificationCount, useShowMessagesCount, useShowNotificationCount } from '../libs/notification-count-setting';
import { useUser, useAuthState, useAuthActions } from '../context/AuthContext';
import { syncEmailLinkStatus } from '../services/email-link.service';
import { getAccountProfile } from '../services/user.service';
import { supabase } from '../services/supabase';
import { withWalletHeader } from '../libs/supabase-wallet-client';
import {
  smsNotificationsService,
  type SmsNotificationStatus,
} from '../services/sms-notifications.service';
import SmsNotificationsSheet from '../components/Settings/SmsNotificationsSheet';
import MutedNotificationAccounts from '../components/Settings/MutedNotificationAccounts';
import { IS_APP_STORE_BUILD } from '../config/storefront';
import { useGateToHome } from '../hooks/useGateToHome';
import { toastError } from '../libs';
import { createLogger } from '../libs/logger';
import {
  type NotificationPreferences,
  type NotificationPreferenceKey,
  getDefaultNotificationPreferences,
  mergePreferences,
  updateNotificationPreferences,
  getNotificationPermissionStatus,
  getPushRegistrationState,
  subscribePushRegistrationState,
} from '../services/push/push.service';
import { theme } from '../theme';
import { useAppPrefs, setAppPref } from '../hooks/useAppPrefs';
import {
  PUBLIC_CHAT_MAX_PER_HOUR,
  setPublicChatAlertsEnabled,
  setPublicChatAlertsPerHour,
  usePublicChatAlertsEnabled,
  usePublicChatAlertsPerHour,
} from '../libs/public-chat-alerts';
import { SettingsOptionModal, Divider } from '../components/Settings/SettingsPrimitives';
import { revealSetting } from '../libs/settings-search';
import { useRtlRows } from '../libs/rtl-rows';

const logger = createLogger('NotificationSettings');

/**
 * A ladder rather than every number to 69: the useful range is logarithmic —
 * the difference between 1 and 3 an hour is a different product, the difference
 * between 44 and 45 is nothing — and 69 is the ceiling the room may reach for.
 * Same steps web offers.
 */
const PUBLIC_CHAT_RATE_STEPS = [1, 3, 6, 12, 20, 30, 45, PUBLIC_CHAT_MAX_PER_HOUR];

/** 00:00–23:00, the same 24 options web's quiet-hours selects offer. */
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const formatHour = (h: number) => `${String(h).padStart(2, '0')}:00`;

type NotificationTypeConfig = {
  key: NotificationPreferenceKey;
  label: string;
  description: string;
  icon: IconName;
  iconColor: string;
  category: 'engagement' | 'social' | 'monetization' | 'content';
};

type TypeRowProps = {
  config: NotificationTypeConfig;
  inAppValue: boolean;
  pushValue: boolean;
  onInAppToggle: (value: boolean) => void;
  onPushToggle: (value: boolean) => void;
  inAppDisabled: boolean;
  pushDisabled: boolean;
};

const TypeRow: React.FC<TypeRowProps> = ({
  config, inAppValue, pushValue, onInAppToggle, onPushToggle, inAppDisabled, pushDisabled,
}) => {
  const { t } = useTranslation();
  const { tile } = useFlatStyles();
  const inAppLabel = t('settings.notifInApp');
  const pushLabel = t('settings.notifPush');
  return (
    <View className="px-4 py-3">
      <View className="flex-row items-center mb-2.5">
        <View className="mr-3 w-8 h-8 rounded-lg bg-theme-neutrals-700/50 items-center justify-center" style={tile}>
          <Icon name={config.icon} size={16} color={config.iconColor} />
        </View>
        <View className="flex-1">
          <Text className="text-sm font-medium text-white">{config.label}</Text>
          <Text className="text-xs text-theme-neutrals-500">{config.description}</Text>
        </View>
      </View>
      <View className="flex-row justify-end items-center ml-11 gap-5">
        <View className="flex-row items-center">
          <Text className="text-xs mr-2.5 text-theme-neutrals-400">{inAppLabel}</Text>
          <CustomSwitch
            value={inAppDisabled ? false : inAppValue}
            onValueChange={onInAppToggle}
            disabled={inAppDisabled}
            accessibilityLabel={`${config.label}, ${inAppLabel}`}
          />
        </View>
        <View className="flex-row items-center">
          <Text className="text-xs mr-2.5 text-theme-neutrals-400">{pushLabel}</Text>
          <CustomSwitch
            value={pushDisabled ? false : pushValue}
            onValueChange={onPushToggle}
            disabled={pushDisabled}
            accessibilityLabel={`${config.label}, ${pushLabel}`}
          />
        </View>
      </View>
    </View>
  );
};

const NotificationSettingsScreen: React.FC<any> = ({ navigation, embedded }) => {
  // Embedded inside Settings there is no `navigation` prop.
  const rootNavigation = useNavigation<any>();
  const user = useUser();
  const { isSignedIn, needsUsername } = useAuthState();
  const { patchUser } = useAuthActions();
  const userAddress = ((user as any)?.address || (user as any)?.walletAddress || '') as string;
  const allow = isSignedIn && !needsUsername;
  useGateToHome(allow);
  const { t } = useTranslation();
  const { openRow, tile } = useFlatStyles();
  const rtl = useRtlRows();
  const isFocused = useIsFocused();
  const queryClient = useQueryClient();
  const completionWallet = userAddress.toLowerCase();
  const completionLabel = t('settings.notifyLikedRequestCompletion');
  const completionPreference = useQuery({
    queryKey: ['liked-request-completion', completionWallet],
    enabled: allow && isFocused && !!completionWallet,
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await withWalletHeader(
        supabase.rpc('get_liked_request_completion_preference'), completionWallet,
      );
      if (error) throw error;
      return data as boolean;
    },
  });
  const updateCompletionPreference = useMutation({
    mutationFn: async ({ wallet, enabled }: { wallet: string; enabled: boolean }) => {
      const { data, error } = await withWalletHeader(
        supabase.rpc('set_liked_request_completion_preference', { p_enabled: enabled }), wallet,
      );
      if (error) throw error;
      return data as boolean;
    },
    onSuccess: async (enabled, { wallet }) => {
      const queryKey = ['liked-request-completion', wallet];
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, enabled);
    },
    onError: () => toastError(null, t('settings.failedUpdateProfile')),
  });

  const NOTIFICATION_TYPES: NotificationTypeConfig[] = useMemo(() => [
    { key: 'likes', label: t('settings.likes'), description: t('settings.notifLikesDesc'), icon: 'Heart', iconColor: '#9ca3af', category: 'engagement' },
    { key: 'comments', label: t('settings.comments'), description: t('settings.notifCommentsDesc'), icon: 'MessageCircle', iconColor: '#9ca3af', category: 'engagement' },
    { key: 'commentReplies', label: t('settings.notifReplies'), description: t('settings.notifRepliesDesc'), icon: 'MessageSquare', iconColor: '#9ca3af', category: 'engagement' },
    { key: 'mentions', label: t('settings.notifMentions'), description: t('settings.notifMentionsDesc'), icon: 'AtSign', iconColor: '#9ca3af', category: 'engagement' },
    { key: 'newFollowers', label: t('settings.newFollowers'), description: t('settings.notifNewFollowersDesc'), icon: 'UserPlus', iconColor: '#9ca3af', category: 'social' },
    { key: 'livestreamStart', label: t('settings.notifLiveStreams'), description: t('settings.notifLiveStreamsDesc'), icon: 'Radio', iconColor: '#9ca3af', category: 'social' },
    { key: 'tips', label: t('settings.notifTips'), description: t('settings.notifTipsDesc'), icon: 'Banknote', iconColor: '#9ca3af', category: 'monetization' },
    { key: 'subscriptions', label: t('settings.notifSubscriptions'), description: t('settings.notifSubscriptionsDesc'), icon: 'CircleCheck', iconColor: '#9ca3af', category: 'monetization' },
    { key: 'ppvPurchases', label: t('settings.notifPurchases'), description: t('settings.notifPurchasesDesc'), icon: 'LockOpen', iconColor: '#9ca3af', category: 'monetization' },
    { key: 'milestones', label: t('settings.notifMilestones'), description: t('settings.notifMilestonesDesc'), icon: 'Trophy', iconColor: '#9ca3af', category: 'content' },
    { key: 'accountAlerts', label: t('settings.notifAccountAlerts'), description: t('settings.notifAccountAlertsDesc'), icon: 'ShieldCheck', iconColor: '#9ca3af', category: 'content' },
    { key: 'announcements', label: t('settings.notifAnnouncements'), description: t('settings.notifAnnouncementsDesc'), icon: 'Megaphone', iconColor: '#9ca3af', category: 'content' },
  ], [t]);

  const CATEGORIES: { key: string; label: string; icon: IconName }[] = useMemo(() => [
    { key: 'engagement', label: t('settings.categoryEngagement'), icon: 'Heart' },
    { key: 'social', label: t('settings.categorySocial'), icon: 'Users' },
    { key: 'monetization', label: t('settings.categoryEarnings'), icon: 'Wallet' },
    { key: 'content', label: t('settings.categoryContent'), icon: 'Video' },
  ], [t]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [privateMessagePreference, setPrivateMessagePreference] = useState<{ address: string; enabled: boolean } | null>(null);
  const [savingPrivateMessagePreference, setSavingPrivateMessagePreference] = useState(false);
  const [pushPermissionGranted, setPushPermissionGranted] = useState(false);
  // Permission is not delivery. This is the other half: whether a token was
  // ever minted for this install.
  const pushRegistration = useSyncExternalStore(
    subscribePushRegistrationState,
    getPushRegistrationState,
    () => 'unknown' as const,
  );
  const pushUnreachable = pushPermissionGranted && pushRegistration === 'unavailable';
  const [prefs, setPrefs] = useState<NotificationPreferences>(getDefaultNotificationPreferences());
  /**
   * The address notification emails would go to, masked, or null if this
   * account has none. Linking one is web-only, so here it only decides whether
   * the email switch can be flipped at all — a switch sitting on over a
   * channel with no destination is worse than no switch.
   */
  const [notifyEmail, setNotifyEmail] = useState<string | null>(null);
  /**
   * The paid channel's state: whether it is available at all, unlocked, and
   * pointed at a proven number. The switch below cannot do anything useful
   * without all three, so this decides whether it is even enabled — the same
   * reasoning as notifyEmail above, with money on top.
   */
  const [smsStatus, setSmsStatus] = useState<SmsNotificationStatus | null>(null);
  const [smsSheetOpen, setSmsSheetOpen] = useState(false);
  /** Whether the "what to text" picker is open. */
  const [smsScopePicker, setSmsScopePicker] = useState(false);
  /** Which quiet-hours bound the picker is editing, if any. */
  const [hourPicker, setHourPicker] = useState<'start' | 'end' | null>(null);

  // Buy Bot alerts are device-local on both clients. This used to live under
  // `dehub_buybot_hidden`, which web never reads — web's `use-buy-bot-hidden`
  // uses `dehub_hide_buy_bot`. `useAppPrefs` owns that key now, so the two
  // clients finally name the same preference the same way.
  // Public chat alerts: opt-in, with a ceiling on how often the room may
  // interrupt. Device-local on both clients, under web's key names.
  const publicChatAlerts = usePublicChatAlertsEnabled();
  const publicChatPerHour = usePublicChatAlertsPerHour();
  /** Whether the cards-per-hour picker is open. */
  const [ratePicker, setRatePicker] = useState(false);

  const { buyBotHidden, coach: coachEnabled } = useAppPrefs();
  const buyBotAlerts = !buyBotHidden;
  const showBellCount = useShowNotificationCount();
  const showMessagesCount = useShowMessagesCount();
  const onToggleBuyBot = useCallback((val: boolean) => {
    setAppPref('buyBotHidden', !val);
  }, []);
  // Coaching suggestions in the comment composer. Not a notification, but it
  // is about comments and this is where people look for anything the comment
  // box does. Device-local, same key web writes.
  const onToggleCoach = useCallback((val: boolean) => {
    setAppPref('coach', val);
  }, []);

  useEffect(() => {
    const loadPrefs = async () => {
      try {
        const permStatus = await getNotificationPermissionStatus();
        setPushPermissionGranted(permStatus.granted);
        const userPrefs = (user as any)?.notificationPreferences;
        if (userPrefs) {
          try {
            const parsed = typeof userPrefs === 'string' ? JSON.parse(userPrefs) : userPrefs;
            const { privateMessagePushOnly: _privateMessagePushOnly, ...channelPrefs } = parsed ?? {};
            setPrefs(mergePreferences(getDefaultNotificationPreferences(), channelPrefs));
          } catch {
            logger.warn('Failed to parse notification preferences');
          }
        }
      } finally {
        setLoading(false);
      }
    };
    loadPrefs();
    syncEmailLinkStatus().then(status => {
      setNotifyEmail(status?.notifyEmail ?? null);
    });
    smsNotificationsService.status().then(setSmsStatus);
    // Load once per account. The user object is replaced on every patch (the
    // unread-count poll does it every minute), and re-reading the server
    // snapshot then snapped the switches back to it, and the next toggle
    // saved those reverted values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userAddress]);

  useEffect(() => {
    if (!allow || !userAddress) return;
    let active = true;
    void getAccountProfile(userAddress).then(profile => {
      const prefs = (profile as { notificationPreferences?: { privateMessagePushOnly?: boolean } } | undefined)?.notificationPreferences;
      if (active && profile) {
        setPrivateMessagePreference({ address: userAddress, enabled: prefs?.privateMessagePushOnly === true });
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [allow, userAddress]);

  const togglePrivateMessagePushOnly = async (enabled: boolean) => {
    setSavingPrivateMessagePreference(true);
    try {
      if (await updateNotificationPreferences({ privateMessagePushOnly: enabled })) {
        if (userAddress) invalidateNotificationSnapshot(userAddress);
        setPrivateMessagePreference(current => current?.address === userAddress ? { ...current, enabled } : current);
      } else {
        toastError(null, t('toasts.failed_to_save_settings'));
      }
    } finally {
      setSavingPrivateMessagePreference(false);
    }
  };

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void getNotificationPermissionStatus().then(({ granted }) => setPushPermissionGranted(granted));
      }
    });
    return () => subscription.remove();
  }, []);

  const savePreferences = useCallback(async (newPrefs: NotificationPreferences) => {
    setSaving(true);
    try {
      const success = await updateNotificationPreferences(newPrefs);
      if (!success) toastError(null, t('toasts.failed_to_save_settings'));
      // Keep the cached user in step with what was sent, so anything that
      // reads user.notificationPreferences later sees the saved values.
      else patchUser({ notificationPreferences: newPrefs } as any).catch(() => {});
    } catch (error) {
      logger.error('Failed to save preferences', error);
      toastError(error, t('toasts.failed_to_save_settings'));
    } finally {
      setSaving(false);
    }
  }, [t, patchUser]);

  /** All three conditions the switch needs before it can mean anything. */
  const smsReady = !!smsStatus?.available && smsStatus.unlocked && smsStatus.phoneVerified;

  /**
   * The "what to text" options, straight from the server.
   *
   * Never a list written here: a scope this client invented would be refused
   * on write and read as 'all' at send time, so the reader would be billed
   * for exactly what they thought they had turned off.
   */
  const smsScopeOptions = useMemo(
    () =>
      (smsStatus?.scopes ?? []).map((value) => ({
        value,
        label: t(`settings.smsScope.${value}`, value),
      })),
    [smsStatus, t],
  );

  // Absent means 'all' — every account that predates this picker carries
  // nothing here, and none of them asked for their texts to stop.
  const smsScope = prefs.smsScope || 'all';

  /**
   * Which of those is missing, in the reader's words. Out of credit leads,
   * because it is the state an ordinary "on" switch would hide.
   */
  const smsRowDescription = useMemo(() => {
    if (!smsStatus) return t('settings.smsNotificationsDesc');
    if (!smsStatus.available) return t('settings.smsUnavailable');
    if (!smsStatus.unlocked) {
      return t('settings.smsNotificationsLocked', {
        dhb: smsStatus.minDepositDhb.toLocaleString(appLocale()),
        usd: smsStatus.minDepositUsd,
      });
    }
    if (!smsStatus.phoneVerified) return t('settings.smsNotificationsNeedsNumber');
    if (smsStatus.priceDhb && smsStatus.balanceDhb < smsStatus.priceDhb) {
      return t('settings.smsNotificationsEmpty');
    }
    return t('settings.smsNotificationsDescReady', {
      phone: smsStatus.phone,
      dhb: (smsStatus.priceDhb ?? 0).toLocaleString(appLocale()),
      count: smsStatus.messagesRemaining ?? 0,
    });
  }, [smsStatus, t]);

  const updatePrefs = useCallback((updates: Partial<NotificationPreferences>) => {
    setPrefs(prev => {
      const newPrefs = { ...prev, ...updates };
      savePreferences(newPrefs);
      return newPrefs;
    });
  }, [savePreferences]);

  const toggleInApp = useCallback((key: NotificationPreferenceKey, value: boolean) => {
    setPrefs(prev => {
      const newPrefs = { ...prev, inApp: { ...prev.inApp, [key]: value } };
      savePreferences(newPrefs);
      return newPrefs;
    });
  }, [savePreferences]);

  const togglePush = useCallback((key: NotificationPreferenceKey, value: boolean) => {
    setPrefs(prev => {
      const newPrefs = { ...prev, push: { ...prev.push, [key]: value } };
      savePreferences(newPrefs);
      return newPrefs;
    });
  }, [savePreferences]);

  const openSystemSettings = useCallback(() => {
    if (Platform.OS === 'ios') Linking.openURL('app-settings:');
    else Linking.openSettings();
  }, []);

  const typesByCategory = useMemo(() => {
    const grouped: Record<string, NotificationTypeConfig[]> = {};
    NOTIFICATION_TYPES.forEach(type => {
      if (!grouped[type.category]) grouped[type.category] = [];
      grouped[type.category].push(type);
    });
    return grouped;
  }, [NOTIFICATION_TYPES]);

  if (loading) {
    return (
      <View className="flex-1 bg-theme-neutrals-900">
        {!embedded && <ScreenHeader title={t('settings.notifications')} canGoBack />}
        <View className="flex-1 items-center justify-center">
          <DeHubLoader size={56} />
        </View>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      {!embedded && (
        <ScreenHeader
          title={t('settings.notifications')}
          canGoBack
          rightContent={saving ? <ActivityIndicator size="small" color={theme.colors.accent} /> : undefined}
        />
      )}
      <SettingsScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 32 }}>
        {!pushPermissionGranted && (
          <TouchableOpacity
            onPress={openSystemSettings}
            className="mt-4 p-4 bg-white/10 border border-white/20 rounded-xl flex-row items-center"
            style={openRow}
          >
            <View className="w-10 h-10 rounded-xl bg-white/15 items-center justify-center mr-3" style={tile}>
              <Icon name="BellOff" size={20} color="#D4D4D8" />
            </View>
            <View className="flex-1">
              <Text className="text-white/80 text-sm font-semibold">{t('settings.pushNotificationsDisabled')}</Text>
              <Text className="text-white/80 text-xs mt-0.5">{t('settings.tapEnableSystemSettings')}</Text>
            </View>
            <Icon name="ChevronRight" size={18} color="#D4D4D8" />
          </TouchableOpacity>
        )}

        {pushUnreachable && (
          <View className="mt-4 p-4 bg-white/10 border border-amber-500/40 rounded-xl flex-row items-center" style={openRow}>
            <View className="w-10 h-10 rounded-xl bg-white/15 items-center justify-center mr-3" style={tile}>
              <Icon name="BellOff" size={20} color="#D4D4D8" />
            </View>
            <View className="flex-1">
              <Text className="text-white/80 text-sm font-semibold">{t('settings.pushNotRegistered')}</Text>
              <Text className="text-white/80 text-xs mt-0.5">{t(Platform.OS === 'ios' ? 'settings.pushNotRegisteredDescIos' : 'settings.pushNotRegisteredDesc')}</Text>
            </View>
          </View>
        )}

        <SettingsAnchor id="master-controls">
          <View className="mt-4">
            <Text className="text-theme-neutrals-400 text-sm font-medium mb-2">{t('settings.masterControls')}</Text>
            <View className="-mx-4">
              <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                  <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                    <Icon name="Bell" size={20} color="#8B8D90" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.inAppNotificationsLabel')}</Text>
                    <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">{t('settings.inAppNotificationsDesc')}</Text>
                  </View>
                </View>
                <CustomSwitch value={prefs.inAppEnabled} onValueChange={(v) => updatePrefs({ inAppEnabled: v })} />
              </View>
              <Divider />
              <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                  <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                    <Icon name="Smartphone" size={20} color="#8B8D90" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.pushNotifications')}</Text>
                    <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">{t('settings.pushNotificationsDeviceDesc')}</Text>
                  </View>
                </View>
                <CustomSwitch
                  value={prefs.pushEnabled}
                  onValueChange={(v) => updatePrefs({ pushEnabled: v })}
                  disabled={!pushPermissionGranted}
                />
              </View>
              <Divider />
              <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                  <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                    <Icon name="Mail" size={20} color="#8B8D90" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.emailNotifications')}</Text>
                    <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">
                      {notifyEmail
                        ? t('settings.emailNotificationsDescLinked', { email: notifyEmail })
                        : t('settings.emailNotificationsNoAddressMobile')}
                    </Text>
                  </View>
                </View>
                <CustomSwitch
                  value={prefs.emailEnabled}
                  onValueChange={(v) => updatePrefs({ emailEnabled: v })}
                  disabled={!notifyEmail}
                />
              </View>
              {/* Text alerts run on token credit, so the App Store build leaves them out. */}
              {!IS_APP_STORE_BUILD && (
              <>
              <Divider />
              {/*
                The only switch on this screen that spends money. It stays
                disabled until the channel is unlocked and a number is proven,
                and the row's second line says which of those is missing —
                a toggle that turns on over a channel that cannot deliver is
                worse than one that will not turn on.
              */}
              <View className="px-4 py-2 flex-row items-center justify-between">
                <TouchableOpacity
                  className="flex-row items-center flex-1 pr-3"
                  activeOpacity={0.7}
                  onPress={() => setSmsSheetOpen(true)}
                >
                  <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                    <Icon name="MessageSquare" size={20} color="#8B8D90" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.smsNotifications')}</Text>
                    <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">{smsRowDescription}</Text>
                  </View>
                </TouchableOpacity>
                <CustomSwitch
                  value={prefs.smsEnabled && smsReady}
                  onValueChange={(v) => updatePrefs({ smsEnabled: v })}
                  disabled={!smsReady}
                />
              </View>
              {/*
                Only while the channel is on. A "what to text" picker above a
                channel that is off is a control over nothing, and the row
                above already carries two states — locked, no number — that
                need the reader's attention more.
              */}
              {smsReady && prefs.smsEnabled && smsScopeOptions.length > 0 && (
                <>
                  <Divider />
                  <TouchableOpacity
                    className="px-4 py-2 flex-row items-center justify-between"
                    activeOpacity={0.7}
                    onPress={() => setSmsScopePicker(true)}
                  >
                    <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                      <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                        <Icon name="ListFilter" size={20} color="#8B8D90" />
                      </View>
                      <View className="flex-1">
                        <Text className="text-white text-base leading-5 font-medium">{t('settings.smsScopeLabel')}</Text>
                        <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">{t('settings.smsScopeDesc')}</Text>
                      </View>
                    </View>
                    <Text className="text-theme-neutrals-400 text-sm" numberOfLines={1}>
                      {t(`settings.smsScope.${smsScope}`, smsScope)}
                    </Text>
                  </TouchableOpacity>
                </>
              )}
              </>
              )}
            </View>
          </View>
        </SettingsAnchor>

        {(!pushPermissionGranted || !prefs.pushEnabled || !prefs.inAppEnabled) && (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={pushPermissionGranted ? () => revealSetting('master-controls') : openSystemSettings}
            className="mt-4 flex-row items-center justify-between rounded-xl bg-white/5 p-3"
            style={openRow}
          >
            <Text className="flex-1 text-sm text-white mr-2">
              {pushPermissionGranted
                ? t('settings.enableNotificationChannels')
                : t('settings.enableDevicePush')}
            </Text>
            <Icon name="ChevronRight" size={16} color="#8B8D90" />
          </TouchableOpacity>
        )}

        {CATEGORIES.map(category => (
          <SettingsAnchor key={category.key} id={'notify-' + category.key}>
            <View className="mt-6">
              <View className="flex-row items-center mb-2 ml-1">
                <Icon name={category.icon} size={13} color="#9ca3af" />
                <Text className="text-theme-neutrals-500 text-[11px] uppercase ml-1.5 tracking-widest font-semibold">{category.label}</Text>
              </View>
              <View className="-mx-4">
                {typesByCategory[category.key]?.map((type, i) => (
                  <React.Fragment key={type.key}>
                    {i > 0 && <Divider />}
                    <TypeRow
                      config={type}
                      inAppValue={prefs.inApp[type.key] ?? true}
                      pushValue={prefs.push[type.key] ?? true}
                      onInAppToggle={(v) => toggleInApp(type.key, v)}
                      onPushToggle={(v) => togglePush(type.key, v)}
                      inAppDisabled={!prefs.inAppEnabled}
                      pushDisabled={!prefs.pushEnabled || !pushPermissionGranted}
                    />
                  </React.Fragment>
                ))}
                {category.key === 'engagement' && (
                  <SettingsAnchor id="notify-liked-request-completion">
                    <Divider />
                    <View className="px-4 py-3 flex-row items-center">
                      <View className="mr-3 w-8 h-8 rounded-lg bg-theme-neutrals-700/50 items-center justify-center" style={tile}>
                        <Icon name="CircleCheck" size={16} color="#9ca3af" />
                      </View>
                      <Text className="flex-1 pr-3 text-sm font-medium text-white">{completionLabel}</Text>
                      <CustomSwitch
                        value={completionPreference.data === true}
                        onValueChange={enabled => updateCompletionPreference.mutate({ wallet: completionWallet, enabled })}
                        disabled={typeof completionPreference.data !== 'boolean' || updateCompletionPreference.isPending}
                        accessibilityLabel={completionLabel}
                      />
                    </View>
                  </SettingsAnchor>
                )}
                {category.key === 'social' && (
                  <SettingsAnchor id="private-message-push-only">
                    <Divider />
                    <View className="px-4 py-3 flex-row items-center">
                      <View className="mr-3 w-8 h-8 rounded-lg bg-theme-neutrals-700/50 items-center justify-center" style={tile}>
                        <Icon name="Mail" size={16} color="#9ca3af" />
                      </View>
                      <View className="flex-1 pr-3">
                        <Text className="text-sm font-medium text-white">
                          {t('settings.privateMessagePushOnly', 'Private messages: push only')}
                        </Text>
                        <Text className="text-xs text-theme-neutrals-500">
                          {t('settings.privateMessagePushOnlyDesc', 'Get one-to-one message alerts by push only. Existing private message alerts are hidden in Notifications while this is on.')}
                        </Text>
                      </View>
                      <CustomSwitch
                        value={privateMessagePreference?.address === userAddress && privateMessagePreference.enabled}
                        onValueChange={togglePrivateMessagePushOnly}
                        disabled={privateMessagePreference?.address !== userAddress || savingPrivateMessagePreference}
                        accessibilityLabel={t('settings.privateMessagePushOnly', 'Private messages: push only')}
                      />
                    </View>
                  </SettingsAnchor>
                )}
              </View>
            </View>
          </SettingsAnchor>
        ))}

        <SettingsAnchor id="muted-notification-accounts">
          <MutedNotificationAccounts />
        </SettingsAnchor>

        <SettingsAnchor id="chat">
          <View className="mt-6">
            <View className="flex-row items-center mb-2 ml-1">
              <Icon name="MessageSquare" size={13} color="#9ca3af" />
              <Text className="text-theme-neutrals-500 text-[11px] uppercase ml-1.5 tracking-widest font-semibold">{t('settings.chatSection')}</Text>
            </View>
            <View className="-mx-4">
              <View className="px-4 py-2 flex-row items-center justify-between">
                <View className="flex-row items-center flex-1 pr-3">
                  <View className="mr-3 w-8 h-8 rounded-lg bg-theme-neutrals-700/50 items-center justify-center" style={tile}>
                    <Icon name="MessagesSquare" size={16} color="#9ca3af" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.publicChatAlerts')}</Text>
                    <Text className="text-theme-neutrals-500 text-xs">
                      {publicChatAlerts
                        ? t('settings.publicChatAlertsOnDesc')
                        : t('settings.publicChatAlertsDesc')}
                    </Text>
                  </View>
                </View>
                <CustomSwitch value={publicChatAlerts} onValueChange={setPublicChatAlertsEnabled} />
              </View>
              {publicChatAlerts && (
                <>
                  <Divider />
                  <TouchableOpacity
                    onPress={() => setRatePicker(true)}
                    activeOpacity={0.7}
                    className="px-4 py-2 flex-row items-center justify-between"
                  >
                    <View className="flex-1 pr-3">
                      <Text className="text-white text-base leading-5 font-medium">{t('settings.publicChatAlertsRate')}</Text>
                      <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">{t('settings.publicChatAlertsRateHint')}</Text>
                    </View>
                    <View className="bg-theme-neutrals-700 px-4 py-2.5 rounded-xl">
                      <Text className="text-white text-sm">
                        {t('settings.publicChatAlertsRateOption', { count: publicChatPerHour })}
                      </Text>
                    </View>
                  </TouchableOpacity>
                </>
              )}
              {/* Token buy alerts: not in the App Store build. */}
              {!IS_APP_STORE_BUILD && (
              <>
              <Divider />
              <View className="px-4 py-2 flex-row items-center justify-between">
                <View className="flex-row items-center flex-1 pr-3">
                  <View className="mr-3 w-8 h-8 rounded-lg bg-theme-neutrals-700/50 items-center justify-center" style={tile}>
                    <Icon name="Bot" size={16} color="#9ca3af" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.buyBotAlerts')}</Text>
                    <Text className="text-theme-neutrals-500 text-xs">{t('settings.buyBotAlertsDesc')}</Text>
                  </View>
                </View>
                <CustomSwitch value={buyBotAlerts} onValueChange={onToggleBuyBot} />
              </View>
              </>
              )}
              <Divider />
              <View className="px-4 py-2 flex-row items-center justify-between" testID="bell-count-row">
                <View className="flex-row items-center flex-1 pr-3">
                  <View className="mr-3 w-8 h-8 rounded-lg bg-theme-neutrals-700/50 items-center justify-center" style={tile}>
                    <Icon name="Bell" size={16} color="#9ca3af" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.notificationShowCount', { defaultValue: 'Show the number on the bell' })}</Text>
                    <Text className="text-theme-neutrals-500 text-xs">{t('settings.notificationShowCountDesc', { defaultValue: 'See how many notifications are unread instead of just the glow' })}</Text>
                  </View>
                </View>
                <CustomSwitch value={showBellCount} onValueChange={setShowNotificationCount} />
              </View>
              <Divider />
              <View className="px-4 py-2 flex-row items-center justify-between" testID="messages-count-row">
                <View className="flex-row items-center flex-1 pr-3">
                  <View className="mr-3 w-8 h-8 rounded-lg bg-theme-neutrals-700/50 items-center justify-center" style={tile}>
                    <Icon name="MessageEnvelope" size={16} color="#9ca3af" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.messagesShowCount', { defaultValue: 'Show the number on Messages' })}</Text>
                    <Text className="text-theme-neutrals-500 text-xs">{t('settings.messagesShowCountDesc', { defaultValue: 'See how many messages are unread instead of just the glow' })}</Text>
                  </View>
                </View>
                <CustomSwitch value={showMessagesCount} onValueChange={setShowMessagesCount} />
              </View>
              <Divider />
              <View className="px-4 py-2 flex-row items-center justify-between" testID="coach-suggestions-row">
                <View className="flex-row items-center flex-1 pr-3">
                  <View className="mr-3 w-8 h-8 rounded-lg bg-theme-neutrals-700/50 items-center justify-center" style={tile}>
                    <Icon name="Sparkles" size={16} color="#9ca3af" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('conversation.coach.settingLabel')}</Text>
                    <Text className="text-theme-neutrals-500 text-xs">{t('conversation.coach.settingHint')}</Text>
                  </View>
                </View>
                <CustomSwitch value={coachEnabled} onValueChange={onToggleCoach} />
              </View>
            </View>
          </View>
        </SettingsAnchor>

        <SettingsAnchor id="quiet-hours">
          <View className="mt-6">
            <Text className="text-theme-neutrals-400 text-sm font-medium mb-2">{t('settings.quietHours')}</Text>
            <View className="-mx-4">
              <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center justify-between`}>
                <View className={rtl ? "flex-row-reverse items-center flex-1 pl-3" : "flex-row items-center flex-1 pr-3"}>
                  <View className={`${rtl ? "ml-3" : "mr-3"} w-5 h-5 items-center justify-center`}>
                    <Icon name="Moon" size={20} color="#8B8D90" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-base leading-5 font-medium">{t('settings.enableQuietHours')}</Text>
                    <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5">{t('settings.quietHoursPauseDesc')}</Text>
                  </View>
                </View>
                <CustomSwitch
                  value={prefs.quietHours?.enabled ?? false}
                  onValueChange={(v) => updatePrefs({ quietHours: { ...prefs.quietHours, enabled: v } })}
                  disabled={!prefs.pushEnabled || !pushPermissionGranted}
                />
              </View>
              {prefs.quietHours?.enabled && prefs.pushEnabled && (
                <>
                  <Divider />
                  <View className="px-4 py-3">
                    <View className="flex-row items-center justify-between">
                      <View className="flex-1">
                        <Text className="text-theme-neutrals-400 text-xs mb-1">{t('settings.quietHoursFrom')}</Text>
                        <TouchableOpacity
                          onPress={() => setHourPicker('start')}
                          activeOpacity={0.7}
                          className="bg-theme-neutrals-700 px-4 py-2.5 rounded-xl"
                        >
                          <Text className="text-white text-sm">{formatHour(prefs.quietHours.start)}</Text>
                        </TouchableOpacity>
                      </View>
                      <View className="px-4">
                        <Icon name="ArrowRight" size={16} color="#6b7280" />
                      </View>
                      <View className="flex-1">
                        <Text className="text-theme-neutrals-400 text-xs mb-1">{t('settings.quietHoursTo')}</Text>
                        <TouchableOpacity
                          onPress={() => setHourPicker('end')}
                          activeOpacity={0.7}
                          className="bg-theme-neutrals-700 px-4 py-2.5 rounded-xl"
                        >
                          <Text className="text-white text-sm">{formatHour(prefs.quietHours.end)}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                    <Text className="text-theme-neutrals-500 text-xs mt-2">
                      {t('settings.quietHoursSilencedNote')}
                    </Text>
                  </View>
                </>
              )}
            </View>
          </View>
        </SettingsAnchor>

        {/* Who may reach you at all — Mastodon's notification filters. The
            server applies it as each notification is made (backend
            notification-policy); filtered ones are only reachable from the
            Filtered notifications row here. */}
        <SettingsAnchor id="notification-filters">
          <View className="mt-6">
            <Text className="text-theme-neutrals-400 text-sm font-medium mb-1">{t('notificationFilters.title')}</Text>
            <Text className="text-theme-neutrals-500 text-xs mb-2">{t('notificationFilters.description')}</Text>
            {(['notFollowing', 'notFollowers', 'newAccounts'] as const).map((key) => (
              <View key={key} className="py-2">
                <Text className="text-white text-base mb-2">{t(`notificationFilters.${key}`)}</Text>
                <View className="flex-row flex-wrap">
                  {(['accept', 'filter', 'drop'] as const).map((value) => {
                    const selected = (prefs.policy?.[key] ?? 'accept') === value;
                    return (
                      <TouchableOpacity
                        key={value}
                        onPress={() => updatePrefs({ policy: { ...(prefs.policy ?? {}), [key]: value } })}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        className={`mr-2 mb-1 rounded-full px-3 py-1.5 ${selected ? 'bg-white' : 'bg-white/10'}`}
                      >
                        <Text className={`text-xs ${selected ? 'text-black font-semibold' : 'text-white'}`}>
                          {t(`notificationFilters.${value}`)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ))}
            <TouchableOpacity
              onPress={() => rootNavigation.push(ScreenNames.Notifications, { filtered: true })}
              accessibilityRole="button"
              testID="filtered-notifications-link"
              className="mt-2 flex-row items-center justify-between rounded-xl bg-white/5 px-4 py-3"
              style={openRow}
            >
              <View className="flex-row items-center">
                <Icon name="Funnel" size={16} color="#8B8D90" />
                <Text className="ml-2 text-white text-sm">{t('notificationFilters.filteredTitle')}</Text>
              </View>
              <Icon name="ChevronRight" size={16} color="#8B8D90" />
            </TouchableOpacity>
          </View>
        </SettingsAnchor>

        <View className="mt-6 p-4 bg-white/5 rounded-xl flex-row items-start" style={openRow && { ...openRow, borderBottomWidth: 0 }}>
          <Icon name="Info" size={16} color="#6b7280" />
          <Text className="text-theme-neutrals-500 text-xs ml-2 flex-1">
            {t('settings.notifInfoNote')}
          </Text>
        </View>
      </SettingsScrollView>

      {/* Quiet-hours bound picker — the From/To buttons were previously inert,
          so quiet hours could only ever run on the 22:00→08:00 default while
          web let you choose. */}
      <SettingsOptionModal
        visible={hourPicker !== null}
        onClose={() => setHourPicker(null)}
        title={hourPicker === 'end' ? t('settings.quietHoursTo') : t('settings.quietHoursFrom')}
        value={String(
          hourPicker === 'end' ? prefs.quietHours?.end ?? 8 : prefs.quietHours?.start ?? 22
        )}
        options={HOURS.map((h) => ({ value: String(h), label: formatHour(h) }))}
        onSelect={(value) => {
          const hour = Number(value);
          if (!Number.isFinite(hour)) return;
          updatePrefs({
            quietHours: {
              ...prefs.quietHours,
              [hourPicker === 'end' ? 'end' : 'start']: hour,
            },
          });
        }}
        maxHeight="60%"
      />

      {/* How often public chat may interrupt. The limit counts cards, not
          messages — see libs/notification-digest for why running out delays a
          card instead of dropping what it would have said. */}
      <SettingsOptionModal
        visible={ratePicker}
        onClose={() => setRatePicker(false)}
        title={t('settings.publicChatAlertsRate')}
        value={String(publicChatPerHour)}
        options={PUBLIC_CHAT_RATE_STEPS.map((n) => ({
          value: String(n),
          label: t('settings.publicChatAlertsRateOption', { count: n }),
        }))}
        onSelect={(value) => setPublicChatAlertsPerHour(Number(value))}
      />

      {/* The one control that narrows what the paid channel is for. Its
          options come from the server, so this can never offer a choice the
          backend would refuse to honour. */}
      <SettingsOptionModal
        visible={smsScopePicker}
        onClose={() => setSmsScopePicker(false)}
        title={t('settings.smsScopeLabel')}
        value={smsScope}
        options={smsScopeOptions}
        onSelect={(value) => updatePrefs({ smsScope: value })}
        maxHeight="70%"
      />

      {/* Deposit and phone verification for the paid channel. Everything with
          a price on it lives in here rather than on the row, so nothing on
          this screen can start spending money by accident. */}
      <SmsNotificationsSheet
        visible={smsSheetOpen}
        onClose={() => setSmsSheetOpen(false)}
        status={smsStatus}
        onChanged={() => {
          smsNotificationsService.status().then(setSmsStatus);
        }}
      />
    </View>
  );
};

export default NotificationSettingsScreen;
