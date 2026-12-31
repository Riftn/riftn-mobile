import { ACCOUNT_BANNED_CODE } from '../../libs/account-banned';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { AppState, Platform } from 'react-native';
import { readDmMute } from '../../libs/dmMute';
import { isConversationOpen } from '../../libs/activeChat';
import { apiClient } from '../../libs/api.client';
import { getDeviceId, getDeviceName } from '../../libs/device';
import { createLogger } from '../../libs/logger';
import { translateCopy as _translateCopy } from '../../i18n/copy';
import { IS_APP_STORE_BUILD } from '../../config/storefront';
import { CALL_RING_CHANNEL, CALL_RING_SOUND, nativeCarriesCallRingtone } from '../../libs/call-ring-support';
import { callScreenSupported, getVoipToken } from '../../modules/call-screen';
import i18n from 'i18next';
import { listenForReplies, registerMessageReplyCategory } from './message-reply';
import { setCategoryInTurn } from './category-queue';
import { showMessageBanner } from '../../libs/message-banner';
import { readNotificationData } from '../../libs/push-tap-data';
import { deviceAccountAddresses, getMutedAccounts, subscribeMutedAccounts, usableSavedToken } from './device-accounts';

const logger = createLogger('PushService');

export type NotificationPreferenceKey =
  | 'likes'
  | 'comments'
  | 'commentReplies'
  | 'mentions'
  | 'newFollowers'
  | 'tips'
  | 'subscriptions'
  | 'ppvPurchases'
  | 'milestones'
  | 'livestreamStart'
  | 'accountAlerts'
  | 'announcements';

export interface QuietHours {
  enabled: boolean;
  start: number; // Hour (0-23)
  end: number;   // Hour (0-23)
  timezone: string;
}

export interface NotificationPreferences {
  inAppEnabled: boolean;
  pushEnabled: boolean;
  /**
   * Notification emails. Opt-in, unlike the other two masters: the address is
   * the one the account signs in with, and consent to a login code is not
   * consent to be mailed. Which types may mail is decided server-side from the
   * `inApp` switches below, so there is no `email` block to go with this.
   */
  emailEnabled: boolean;
  /**
   * Notification texts. Opt-in like email and gated harder: this one costs
   * money to send, so the switch does nothing until the account has
   * unlocked the channel with a deposit and verified a number. Both live
   * behind /notification/sms/* rather than in this object, because they are
   * a purchase and not a preference.
   */
  smsEnabled: boolean;
  /**
   * Which of the eligible types are worth paying to be texted about.
   * 'all' is the default and means every one already switched on below;
   * anything else only narrows. The valid values come from
   * /notification/sms/status — never invent one here, because a scope the
   * server does not know is read as 'all' at send time, so a wrong value
   * bills the reader for exactly what they thought they had turned off.
   */
  smsScope: string;
  inApp: Record<NotificationPreferenceKey, boolean>;
  push: Record<NotificationPreferenceKey, boolean>;
  quietHours: QuietHours;
  /**
   * Who may reach you at all (backend src/notification/notification-policy).
   * Absent keys mean "accept".
   */
  policy?: Partial<Record<'notFollowing' | 'notFollowers' | 'newAccounts', 'accept' | 'filter' | 'drop'>>;
}

export interface PushTokenPayload {
  token: string;
  platform: 'ios' | 'android';
  deviceId: string;
  deviceName?: string;
  /** This build bundles the call ringtone, so calls can ring with it. */
  callRingtone?: boolean;
  /** iPhone: PushKit token for incoming calls on the CallKit call screen. */
  voipToken?: string;
  /** This build shows incoming calls on the phone's own call screen. */
  callScreen?: boolean;
  /** Every account signed in on this phone; each one gets its alerts here. */
  deviceAccounts?: string[];
  /** Accounts this phone stays quiet for (mute in the account switcher). */
  mutedAccounts?: string[];
  /** False when a saved account that is not on screen registers. */
  activeOnDevice?: boolean;
}

export interface NotificationData {
  type: string;
  category?: string;
  deepLink?: string;
  /** Address of the account the push was sent to. */
  recipient?: string;
  // Content-related
  tokenId?: number;
  postType?: 'video' | 'feed-images' | 'feed-simple';
  commentId?: string;
  parentCommentId?: string;
  // Actor-related  
  actorAddress?: string;
  actorUsername?: string;
  // Monetization
  amount?: number;
  currency?: string;
  bountyType?: 'viewer' | 'commentor';
  planId?: string;
  // Livestream
  streamId?: string;
  // Messages
  conversationId?: string;
  conversationType?: 'dm' | 'group';
  senderName?: string;
  // Milestone
  milestone?: string;
  // System
  articleUrl?: string;
  broadcastId?: string;
  // Aggregation
  aggregatedCount?: number;
  // Moderation (in-app metadata)
  moderationType?: string;
  [key: string]: unknown;
}

function conversationIdFromDmLink(deepLink: unknown): string | undefined {
  return typeof deepLink === 'string' ? deepLink.match(/\/dm\/([^/?#]+)/)?.[1] : undefined;
}

// Configure default behavior when notification is received in foreground
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    // With the app open the incoming-call screen is already up; a banner and
    // a second sound on top of it would only be noise.
    const data = readNotificationData(notification) as NotificationData | null;
    const recipient = typeof data?.recipient === 'string' ? data.recipient : undefined;
    const isCall = data?.type === 'incoming_call';
    // A message for the chat already open on screen: the reader is in it, the
    // line lands in the thread, so no banner and no sound.
    const conversationId = typeof data?.conversationId === 'string' && data.conversationId
      ? data.conversationId : conversationIdFromDmLink(data?.deepLink);
    const inOpenChat = data?.type === 'new_message'
      && AppState.currentState === 'active'
      && isConversationOpen(conversationId, recipient);
    const muted = data?.type === 'new_message' && AppState.currentState === 'active' && await readDmMute();
    const show = !isCall && !inOpenChat && !muted;
    // Use the system notification for push-only DMs, including in the foreground.
    const bannered = show
      && data?.type === 'new_message'
      && data.pushOnly !== true && data.pushOnly !== 'true'
      && !!notification.request.identifier
      && AppState.currentState === 'active'
      && typeof conversationId === 'string'
      && showMessageBanner({
        id: notification.request.identifier,
        conversationId,
        group: data.conversationType === 'group',
        title: notification.request.content.title || data.senderName || '',
        body: notification.request.content.body || '',
        recipient,
        actorAddress: data.actorAddress,
      });
    return {
      shouldShowAlert: show && !bannered,
      shouldPlaySound: show,
      shouldSetBadge: show,
      shouldShowBanner: show && !bannered,
      shouldShowList: show,
    };
  },
});

// Replies typed into a message notification are sent from here, even when the
// app was woken in the background and no screen ever mounts.
listenForReplies();

// Singleton state for token registration
let cachedExpoPushToken: string | null = null;
let registrationCanAsk = false;
let registrationPromise: Promise<string | null> | null = null;
let androidChannelsConfigured = false;

/**
 * Validate that a token is a valid Expo push token format.
 * Expo push tokens start with "ExponentPushToken[" and end with "]".
 */
export function isValidExpoPushToken(token: string | null | undefined): boolean {
  if (!token || typeof token !== 'string') return false;
  return token.startsWith('ExponentPushToken[') && token.endsWith(']');
}

/**
 * Get cached Expo push token without triggering a new registration.
 */
export function getCachedPushToken(): string | null {
  return cachedExpoPushToken;
}

/**
 * Whether a push token actually exists, as distinct from whether the reader
 * asked for notifications.
 *
 * Those come apart more often than the settings screen admitted. Registration
 * returns null on a missing EAS project id, on an Expo call that throws, and
 * on a simulator - none of which is a permission problem, and every one of
 * which leaves the push switch sitting on over a device the server can never
 * reach. The provider's only response was an early return, so nothing on the
 * screen could tell the difference.
 *
 *   'unknown'     - registration has not run yet this launch
 *   'unsupported' - a simulator, which cannot hold a token at all
 *   'denied'      - the OS permission is not granted
 *   'registered'  - a token exists and went to the backend
 *   'unavailable' - we asked, and Expo or the app config could not produce one
 */
export type PushRegistrationState =
  | 'unknown'
  | 'unsupported'
  | 'denied'
  | 'registered'
  | 'unavailable';

let registrationState: PushRegistrationState = 'unknown';
const registrationListeners = new Set<() => void>();

function setRegistrationState(next: PushRegistrationState): void {
  if (registrationState === next) return;
  registrationState = next;
  for (const listener of registrationListeners) listener();
}

export function getPushRegistrationState(): PushRegistrationState {
  return registrationState;
}

export function subscribePushRegistrationState(onChange: () => void): () => void {
  registrationListeners.add(onChange);
  return () => {
    registrationListeners.delete(onChange);
  };
}

/**
 * Request push notification permissions and get Expo push token.
 * Returns null if permissions denied or not on physical device.
 * 
 * Uses singleton pattern - if already registered, returns cached token.
 * If registration in progress, returns the same promise.
 */
export async function registerForPushNotifications(
  requestPermission = Platform.OS !== 'android',
  stillEligible: () => boolean = () => true,
): Promise<string | null> {
  // Return cached token if already registered
  if (cachedExpoPushToken) {
    return cachedExpoPushToken;
  }

  if (registrationPromise) {
    // A silent refresh already in flight must not swallow a tap on Allow.
    if (!requestPermission || registrationCanAsk) return registrationPromise;
    const token = await registrationPromise;
    if (token || !stillEligible()) return token;
    return registerForPushNotifications(true, stillEligible);
  }

  // Start new registration
  registrationCanAsk = requestPermission;
  registrationPromise = doRegisterForPushNotifications(requestPermission, stillEligible);
  
  try {
    const token = await registrationPromise;
    cachedExpoPushToken = token;
    return token;
  } finally {
    registrationPromise = null;
  }
}

function allowsNotificationDelivery(settings: Notifications.NotificationPermissionsStatus): boolean {
  return settings.status === 'granted' || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

/**
 * Internal function that does the actual registration work.
 */
async function doRegisterForPushNotifications(requestPermission: boolean, stillEligible: () => boolean): Promise<string | null> {
  // Must be a physical device for push notifications
  if (!Device.isDevice) {
    logger.warn('Push notifications require a physical device');
    setRegistrationState('unsupported');
    return null;
  }

  try {
    // Check existing permissions
    let permission = await Notifications.getPermissionsAsync();
    if (requestPermission && !allowsNotificationDelivery(permission)
      && permission.canAskAgain && stillEligible()) {
      logger.info('Requesting push notification permissions...');
      permission = await Notifications.requestPermissionsAsync();
    }

    if (!allowsNotificationDelivery(permission)) {
      logger.warn('Push notification permission denied');
      setRegistrationState('denied');
      return null;
    }

    // Get the Expo push token
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) {
      logger.error('EAS project ID not found in app config');
      // A bundle shipped without its config lands here, which is why this is
      // reported rather than swallowed.
      setRegistrationState('unavailable');
      return null;
    }

    const tokenResponse = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenResponse.data;

    logger.info('Expo push token obtained');

    // Set up Android notification channels (only once)
    if (Platform.OS === 'android' && !androidChannelsConfigured) {
      await setupAndroidChannels();
      androidChannelsConfigured = true;
    }

    void registerHiddenPreviewLines();
    void registerMessageReplyCategory();

    setRegistrationState('registered');
    return token;
  } catch (error) {
    logger.error('Failed to get push token', error);
    setRegistrationState('unavailable');
    return null;
  }
}

/**
 * iPhones set to hide previews show the app name and a bare "Notification"
 * ("Bildirim" in Turkish) for every push. Each push carries a category (the
 * same id as its Android channel), and a category can name its own line for
 * that case, so a locked phone reads "Someone you follow is live on Riftn".
 * No actions: nothing else about the push changes. Lines follow the app
 * language, so they are set again when it changes.
 */
function hiddenPreviewLines(): Record<string, string> {
  return {
    default: _translateCopy("copy.e587a51bc3ce", { defaultValue: "New on Riftn" }),
    engagement: _translateCopy("copy.d7396f3b8881", { defaultValue: "New like or comment on Riftn" }),
    social: _translateCopy("copy.037a2ecd34b0", { defaultValue: "New follower on Riftn" }),
    monetization: _translateCopy("copy.b63561f1b73a", { defaultValue: "New tip or earning on Riftn" }),
    livestream: _translateCopy("copy.0ae84457a2df", { defaultValue: "Someone you follow is live on Riftn" }),
    calls: _translateCopy("copy.a7bac8dca08b", { defaultValue: "Incoming call on Riftn" }),
    content: _translateCopy("copy.9d309cb4a034", { defaultValue: "Update on your Riftn post" }),
    system: _translateCopy("copy.914be7a9350a", { defaultValue: "Message from Riftn" }),
  };
}

// Keyed on the words, not the language: the language can switch before its
// pack of these lines has downloaded, and the English lines then stuck.
let hiddenPreviewCopy: string | null = null;

export async function registerHiddenPreviewLines(): Promise<void> {
  if (Platform.OS !== 'ios') return;
  const lines = hiddenPreviewLines();
  const key = JSON.stringify(lines);
  if (hiddenPreviewCopy === key) return;
  hiddenPreviewCopy = key;
  try {
    // One at a time: written together they overwrite each other (see category-queue).
    for (const id of Object.keys(lines)) {
      await setCategoryInTurn(id, [], { previewPlaceholder: lines[id] });
    }
  } catch (error) {
    hiddenPreviewCopy = null;
    logger.warn('Failed to set hidden preview lines', error);
  }
}

if (Platform.OS === 'ios') {
  i18n.on?.('languageChanged', () => { void registerHiddenPreviewLines(); });
  // A language pack that lands after the switch brings these lines with it.
  const watchPacks = () => i18n.store?.on?.('added', () => { void registerHiddenPreviewLines(); });
  if (i18n.store) watchPacks(); else i18n.on?.('initialized', watchPacks);
}

/**
 * Set up Android notification channels for different notification types.
 * Channels allow users to customize notifications per category in system settings.
 */
async function setupAndroidChannels(): Promise<void> {
  try {
    // Default channel for general notifications
    await Notifications.setNotificationChannelAsync('default', {
      name: _translateCopy("copy.21b111cbfe6e", { defaultValue: "Default" }),
      description: _translateCopy("copy.590f2733feef", { defaultValue: "General notifications" }),
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#000000',
      sound: 'default',
    });

    // Engagement channel (likes, comments)
    await Notifications.setNotificationChannelAsync('engagement', {
      name: _translateCopy("copy.81b99ac02943", { defaultValue: "Likes & comments" }),
      description: _translateCopy("copy.fb73ee6bfbc2", { defaultValue: "Notifications for likes, comments, and replies" }),
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200],
      lightColor: '#000000',
      sound: 'default',
    });

    // Social channel (follows, mentions)
    await Notifications.setNotificationChannelAsync('social', {
      name: _translateCopy("copy.f1b7505afa5c", { defaultValue: "Social" }),
      description: _translateCopy("copy.0b99e1e77bf2", { defaultValue: "Followers, mentions, and social interactions" }),
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 200],
      lightColor: '#000000',
      sound: 'default',
    });

    // Monetization channel (tips, subscriptions, purchases)
    await Notifications.setNotificationChannelAsync('monetization', {
      name: _translateCopy("copy.2333bf767fe1", { defaultValue: "Tips & earnings" }),
      description: _translateCopy("copy.ad4e2d9a4bde", { defaultValue: "Tips, subscriptions, and purchase notifications" }),
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 100, 250],
      lightColor: '#000000',
      sound: 'default',
    });

    // Live streams channel
    await Notifications.setNotificationChannelAsync('livestream', {
      name: _translateCopy("copy.213b402c329f", { defaultValue: "Live streams" }),
      description: _translateCopy("copy.465549460b2f", { defaultValue: "When creators you follow go live" }),
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 300, 100, 300],
      lightColor: '#000000',
      sound: 'default',
    });

    // Incoming calls. MAX importance so a locked phone lights up and sounds
    // instead of dropping the call into the shade silently.
    await Notifications.setNotificationChannelAsync('calls', {
      name: _translateCopy("copy.b73a5e2ca645", { defaultValue: "Calls" }),
      description: _translateCopy("copy.bf9e71502382", { defaultValue: "Incoming voice and video calls" }),
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 800, 400, 800, 400, 800],
      lightColor: '#000000',
      sound: 'default',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: false,
    });

    // Builds that bundle the ringtone get a second calls channel that plays it
    // (Android takes the sound from the channel and never lets it change, so it
    // cannot be added to "calls" after the fact). The backend only routes calls
    // here for phones that registered with callRingtone.
    if (nativeCarriesCallRingtone()) {
      await Notifications.setNotificationChannelAsync(CALL_RING_CHANNEL, {
        name: _translateCopy("copy.b73a5e2ca645", { defaultValue: "Calls" }),
        description: _translateCopy("copy.bf9e71502382", { defaultValue: "Incoming voice and video calls" }),
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 700, 300, 700, 1400, 700, 300, 700],
        lightColor: '#000000',
        sound: CALL_RING_SOUND,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        bypassDnd: false,
      });
    }

    // Content channel (milestones, moderation)
    await Notifications.setNotificationChannelAsync('content', {
      name: _translateCopy("copy.d5e589f88a38", { defaultValue: "Content updates" }),
      description: _translateCopy("copy.a33bcd1bfeee", { defaultValue: "Milestones, content status, and moderation" }),
      importance: Notifications.AndroidImportance.DEFAULT,
      lightColor: '#000000',
      sound: 'default',
    });

    logger.info('Android notification channels configured');
  } catch (error) {
    logger.error('Failed to set up Android channels', error);
  }
}

// Track the last token registered with backend to avoid duplicates
let lastBackendRegisteredToken: string | null = null;
let backendRegistration = Promise.resolve(false);
let registrationGeneration = 0;

/**
 * Register push token with backend for the authenticated user.
 * Backend will use this to send push notifications to this device.
 * 
 * Includes deduplication - won't register the same token twice.
 */
export async function registerPushTokenWithBackend(token: string): Promise<boolean> {
  // Validate token format before sending to backend
  if (!isValidExpoPushToken(token)) {
    logger.error('Invalid Expo push token format');
    throw new Error('Invalid Expo push token format');
  }

  // PushKit can deliver its token while the initial Expo registration is in flight.
  // Read the latest native token once the preceding write has settled.
  const generation = registrationGeneration;
  const register = () => savePushRegistration(token, generation);
  backendRegistration = backendRegistration.then(register, register);
  return backendRegistration;
}

/** The accounts on this phone, or null when they cannot be read (sent as before). */
async function readDeviceAccounts(): Promise<{
  profiles: import('../../libs/profiles').StoredProfile[];
  current: string | null;
  accounts: string[];
  muted: string[];
} | null> {
  try {
    const { listProfiles, currentIdentity } = await import('../../libs/profiles');
    const [profiles, me] = await Promise.all([listProfiles(), currentIdentity()]);
    const current = me?.address?.toLowerCase() ?? null;
    const accounts = deviceAccountAddresses(profiles, current);
    const muted = getMutedAccounts().filter((address) => accounts.includes(address)).sort();
    return { profiles, current, accounts, muted };
  } catch {
    return null;
  }
}

/** Saved accounts already registered this run, by account and registration. */
const savedAccountRegistrations = new Set<string>();

/**
 * The phone's other saved accounts register too, each with its own sign-in,
 * so their alerts reach this phone without switching to them first.
 */
async function registerSavedAccounts(
  payload: PushTokenPayload,
  device: NonNullable<Awaited<ReturnType<typeof readDeviceAccounts>>>,
  registrationKey: string,
  generation: number,
): Promise<void> {
  for (const profile of device.profiles) {
    if (generation !== registrationGeneration) return;
    const address = profile.address?.toLowerCase();
    if (!address || profile.team || address === device.current || !device.accounts.includes(address)) continue;
    const key = `${address}|${registrationKey}`;
    if (savedAccountRegistrations.has(key)) continue;
    const bearer = usableSavedToken(profile);
    if (!bearer) continue;
    try {
      const response = await apiClient.post('/push/token', { ...payload, activeOnDevice: false }, {
        isAuthRequired: false,
        quiet: true,
        headers: { Authorization: `Bearer ${bearer}` },
      });
      if (response?.success) savedAccountRegistrations.add(key);
    } catch {
      // Registered the next time this account is switched to.
    }
  }
}

async function savePushRegistration(token: string, generation: number): Promise<boolean> {
  if (generation !== registrationGeneration) return false;
  try {
    const voipToken = Platform.OS === 'ios' ? await getVoipToken() : null;
    const device = await readDeviceAccounts();
    const registrationKey = `${token}|${voipToken ?? ''}|${device ? `${device.accounts.join(',')}|${device.muted.join(',')}` : ''}`;
    if (lastBackendRegisteredToken === registrationKey) return true;
    // Use the same persisted native identifier as auth sessions and request
    // headers. A display name is neither unique nor stable, and changing it
    // while Expo keeps the same token creates two rows for one token.
    const deviceId = await getDeviceId();
    if (generation !== registrationGeneration) return false;

    const payload: PushTokenPayload = {
      token,
      platform: Platform.OS as 'ios' | 'android',
      deviceId,
      deviceName: getDeviceName(),
      callRingtone: nativeCarriesCallRingtone(),
      callScreen: callScreenSupported(),
      ...(voipToken ? { voipToken } : {}),
      ...(device ? { deviceAccounts: device.accounts, mutedAccounts: device.muted, activeOnDevice: true } : {}),
    };

    // On a team account the phone still belongs to the person using it: only
    // their own accounts register, and the server refuses the team's.
    const team = device && (await (await import('../../libs/profiles')).readLiveTeamSession());
    if (team) {
      const own = { ...device, current: null, accounts: deviceAccountAddresses(device.profiles, team.actor) };
      await registerSavedAccounts({ ...payload, deviceAccounts: own.accounts }, own, registrationKey, generation);
      return true;
    }

    const response = await apiClient.post('/push/token', payload, { isAuthRequired: true });
    
    if (generation !== registrationGeneration) return false;
    if (response?.success) {
      logger.info('Push token registered with backend');
      lastBackendRegisteredToken = registrationKey;
      if (device) void registerSavedAccounts(payload, device, registrationKey, generation);
      return true;
    }
    
    logger.warn('Backend rejected push token registration');
    return false;
  } catch (error) {
    // Offline or refused (a banned account): it registers on the next start.
    const { status, code } = (error ?? {}) as { status?: number; code?: string };
    if (!status || code === ACCOUNT_BANNED_CODE) logger.warn('Push token not registered', error);
    else logger.error('Failed to register push token with backend', error);
    return false;
  }
}

/**
 * Send the registration again with what this phone knows now, e.g. once the
 * iPhone's VoIP token arrives after the Expo token was already registered.
 */
export async function refreshPushRegistration(): Promise<boolean> {
  const token = cachedExpoPushToken ?? lastBackendRegisteredToken?.split('|')[0] ?? null;
  if (!token || !isValidExpoPushToken(token)) return false;
  return registerPushTokenWithBackend(token);
}

/**
 * Register again whenever an account is added to or removed from this phone,
 * or muted in the switcher, so the server always knows who the phone is for.
 */
export function watchDeviceAccounts(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  const stops: Array<() => void> = [];
  const changed = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (!stopped) void refreshPushRegistration();
    }, 1500);
  };
  stops.push(subscribeMutedAccounts(changed));
  void import('../../libs/profiles')
    .then(({ subscribeProfilesChanged }) => {
      if (stopped) return;
      stops.push(subscribeProfilesChanged(changed));
    })
    .catch(() => {});
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    stops.forEach((stop) => stop());
  };
}

/**
 * Clear the cached registration state (call on logout).
 */
export function clearPushTokenCache(): void {
  registrationGeneration += 1;
  cachedExpoPushToken = null;
  lastBackendRegisteredToken = null;
  androidChannelsConfigured = false;
}

/**
 * Unregister all push tokens for the current user (e.g., on logout).
 */
export async function unregisterPushTokens(): Promise<boolean> {
  try {
    await apiClient.delete('/push/tokens', { isAuthRequired: true });
    logger.info('Push tokens unregistered');
    return true;
  } catch (error) {
    logger.error('Failed to unregister push tokens', error);
    return false;
  }
}

/**
 * Unregister the current device's push token only.
 */
export async function unregisterCurrentDeviceToken(options: { timeoutMs?: number; expectedAddress?: string } = {}): Promise<boolean> {
  try {
    const deviceId = await getDeviceId();
    await apiClient.delete(`/push/token/${encodeURIComponent(deviceId)}`, { isAuthRequired: true, ...options });
    logger.info('Current device push token unregistered');
    return true;
  } catch (error) {
    logger.error('Failed to unregister current device token', error);
    return false;
  }
}

/**
 * Get default notification preferences structure.
 */
export function getDefaultNotificationPreferences(): NotificationPreferences {
  const defaultTypePrefs: Record<NotificationPreferenceKey, boolean> = {
    likes: true,
    comments: true,
    commentReplies: true,
    mentions: true,
    newFollowers: true,
    tips: true,
    subscriptions: true,
    ppvPurchases: true,
    milestones: true,
    livestreamStart: true,
    accountAlerts: true,
    announcements: true,
  };

  // Push mirrors in-app: every type on. These defaults are only ever a display
  // state — nothing writes them at load, and the server treats an absent key as
  // enabled — so any type that starts `false` here describes something the
  // backend is not doing, and only becomes true once an unrelated toggle saves
  // the whole object. Keep the two lists in agreement.
  //
  // One exception: on iOS, Announcements ("Platform news & feature updates")
  // is marketing, and App Review 4.5.4 wants that pushed only after an explicit
  // opt-in, so its push switch starts off there. A saved choice still wins
  // (mergePreferences), and the next save writes the off.
  return {
    inAppEnabled: true,
    pushEnabled: true,
    emailEnabled: false,
    smsEnabled: false,
    smsScope: 'all',
    inApp: { ...defaultTypePrefs },
    push: { ...defaultTypePrefs, announcements: !IS_APP_STORE_BUILD },
    quietHours: {
      enabled: false,
      start: 22, // 10 PM
      end: 8,    // 8 AM (matching API docs)
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  };
}

/**
 * Merge a saved preferences blob onto the defaults.
 *
 * A plain spread is shallow, so a saved `inApp` block replaces the defaults
 * wholesale rather than filling the gaps: a user who has only ever toggled one
 * type ends up with a single key and `undefined` for the other twelve. That
 * currently survives because the screen reads every switch as `value ?? true`,
 * but it means the in-memory object does not describe what the server will do,
 * and `savePreferences` sends that object back verbatim. Merge per block so the
 * two always agree, and so an unknown key from a newer client is preserved
 * rather than dropped on the next save.
 */
export function mergePreferences(
  defaults: NotificationPreferences,
  saved: Partial<NotificationPreferences> | null | undefined,
): NotificationPreferences {
  if (!saved || typeof saved !== 'object') return defaults;
  return {
    ...defaults,
    ...saved,
    inApp: { ...defaults.inApp, ...(saved.inApp ?? {}) },
    push: { ...defaults.push, ...(saved.push ?? {}) },
    quietHours: { ...defaults.quietHours, ...(saved.quietHours ?? {}) },
  };
}

/**
 * Update notification preferences on the backend.
 * Uses the /update_profile endpoint with notificationPreferences field.
 */
export async function updateNotificationPreferences(
  preferences: Partial<NotificationPreferences> & { privateMessagePushOnly?: boolean }
): Promise<boolean> {
  try {
    const formData = new FormData();
    formData.append('notificationPreferences', JSON.stringify(preferences));
    
    const response = await apiClient.post<any>(
      '/update_profile',
      formData,
      { isAuthRequired: true }
    );

    if (response?.result || response?.success) {
      logger.info('Notification preferences updated');
      return true;
    }
    
    return false;
  } catch (error) {
    logger.error('Failed to update notification preferences', error);
    return false;
  }
}

/**
 * Get current app badge count.
 */
export async function getBadgeCount(): Promise<number> {
  try {
    return await Notifications.getBadgeCountAsync();
  } catch {
    return 0;
  }
}

/**
 * Set app badge count.
 */
export async function setBadgeCount(count: number): Promise<boolean> {
  try {
    await Notifications.setBadgeCountAsync(Math.max(0, count));
    return true;
  } catch (error) {
    logger.error('Failed to set badge count', error);
    return false;
  }
}

/**
 * Clear the number on the iPhone app icon.
 *
 * Not on Android: there a count of 0 removes every Riftn alert from the
 * phone's tray, so whatever arrived while the app was closed was gone the
 * moment it opened. Android's own number follows the alerts in the tray.
 */
export async function clearBadge(): Promise<boolean> {
  if (Platform.OS === 'android') return true;
  return setBadgeCount(0);
}

/**
 * Dismiss all delivered notifications.
 */
export async function dismissAllNotifications(): Promise<void> {
  try {
    await Notifications.dismissAllNotificationsAsync();
    logger.debug('All notifications dismissed');
  } catch (error) {
    logger.error('Failed to dismiss notifications', error);
  }
}

/**
 * Dismiss a specific notification by identifier.
 */
export async function dismissNotification(identifier: string): Promise<void> {
  try {
    await Notifications.dismissNotificationAsync(identifier);
  } catch (error) {
    logger.error('Failed to dismiss notification', error);
  }
}

/**
 * Get all presented/delivered notifications.
 */
export async function getPresentedNotifications(): Promise<Notifications.Notification[]> {
  try {
    return await Notifications.getPresentedNotificationsAsync();
  } catch (error) {
    logger.error('Failed to get presented notifications', error);
    return [];
  }
}

/**
 * The bell is open, so this account's alerts have been seen: take them out of
 * the tray. Messages stay until their chat is read, calls until they end, and
 * another account's alerts until that account opens its own bell.
 */
export async function dismissSeenNotifications(recipient: string, isCurrent: () => boolean): Promise<void> {
  const account = recipient.toLowerCase();
  const presented = await getPresentedNotifications();
  if (!isCurrent()) return;
  const seen = presented.filter(notification => {
    const data = readNotificationData(notification);
    if (!data || data.type === 'new_message' || data.type === 'incoming_call') return false;
    return typeof data.recipient === 'string' && data.recipient.toLowerCase() === account;
  });
  await Promise.all(seen.map(notification => dismissNotification(notification.request.identifier)));
}

/** Dismiss the current account's delivered message alerts through this read. */
export async function dismissReadMessageNotifications(
  conversationId: string,
  recipient: string,
  readThrough: number,
  isCurrent: () => boolean,
): Promise<void> {
  const account = recipient.toLowerCase();
  const presented = await getPresentedNotifications();
  if (!isCurrent()) return;

  // Expo exposes UNNotification dates in seconds and Android dates in milliseconds.
  const dateScale = Platform.OS === 'ios' ? 1_000 : 1;
  const matching = presented.filter(notification => {
    const deliveredAt = notification.date * dateScale;
    if (!(deliveredAt > 0 && deliveredAt <= readThrough)) return false;
    const data = readNotificationData(notification);
    // Two accounts on one phone can be participants in the same conversation.
    // An alert without a recipient cannot safely be attributed to either one.
    if (data?.type !== 'new_message' || typeof data.recipient !== 'string' || data.recipient.toLowerCase() !== account) {
      return false;
    }
    const id = typeof data.conversationId === 'string' ? data.conversationId : conversationIdFromDmLink(data.deepLink);
    return id === conversationId;
  });
  await Promise.all(matching.map(notification => dismissNotification(notification.request.identifier)));
}

/**
 * Schedule a local notification immediately (useful for testing).
 */
export async function sendLocalNotification(
  title: string,
  body: string,
  data?: NotificationData
): Promise<string | null> {
  try {
    // iOS answers with an error, not silence, when alerts are switched off.
    if (!allowsNotificationDelivery(await Notifications.getPermissionsAsync())) return null;
    const identifier = await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: data as Record<string, unknown>,
        sound: 'default',
      },
      trigger: null, // Immediate
    });
    return identifier;
  } catch (error) {
    logger.error('Failed to send local notification', error);
    return null;
  }
}

/**
 * Check if push notifications are currently enabled.
 */
export async function arePushNotificationsEnabled(): Promise<boolean> {
  if (!Device.isDevice) return false;
  
  try {
    return allowsNotificationDelivery(await Notifications.getPermissionsAsync());
  } catch {
    return false;
  }
}

/**
 * Get current notification permission status with details.
 */
export async function getNotificationPermissionStatus(): Promise<{
  granted: boolean;
  canAskAgain: boolean;
  status: Notifications.PermissionStatus;
  lookupFailed?: boolean;
}> {
  try {
    const settings = await Notifications.getPermissionsAsync();
    return {
      granted: allowsNotificationDelivery(settings),
      canAskAgain: settings.canAskAgain ?? false,
      status: settings.status,
    };
  } catch {
    return {
      granted: false,
      canAskAgain: true,
      status: Notifications.PermissionStatus.UNDETERMINED,
      lookupFailed: true,
    };
  }
}

export default {
  registerForPushNotifications,
  registerPushTokenWithBackend,
  unregisterPushTokens,
  unregisterCurrentDeviceToken,
  isValidExpoPushToken,
  getCachedPushToken,
  clearPushTokenCache,
  getDefaultNotificationPreferences,
  mergePreferences,
  updateNotificationPreferences,
  getBadgeCount,
  setBadgeCount,
  clearBadge,
  dismissAllNotifications,
  dismissNotification,
  getPresentedNotifications,
  sendLocalNotification,
  arePushNotificationsEnabled,
  getNotificationPermissionStatus,
};
