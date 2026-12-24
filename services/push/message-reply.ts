/**
 * The Reply box on a message notification.
 *
 * The server sends one-to-one message pushes under the 'message_reply'
 * category; this file registers that category with a text field, so the
 * phone's own notification (lock screen, shade, banner) gets a Reply button.
 * expo-notifications already carries categories and text actions in the
 * installed builds, so this arrives with an app update, no store build.
 *
 * Android needs to wake the app to deliver a reply after the process stops.
 * The reply action bypasses chat navigation on both platforms.
 */
import * as Notifications from 'expo-notifications';
import { Platform, ToastAndroid } from 'react-native';
import { keepReply } from '../../libs/notification-reply-draft';
import i18n from 'i18next';
import { translateCopy } from '../../i18n/copy';
import { storage } from '../../libs/storage';
import { createLogger } from '../../libs/logger';
import { readNotificationData } from '../../libs/push-tap-data';
import { setCategoryInTurn } from './category-queue';

const logger = createLogger('MessageReply');

export const MESSAGE_REPLY_CATEGORY = 'message_reply';
export const MESSAGE_REPLY_ACTION = 'reply';

const HANDLED_KEY = 'push.quickReplyHandled';

/** True for a response that came from the Reply box rather than a tap. */
export function isReplyAction(response: Notifications.NotificationResponse | null | undefined): boolean {
  return response?.actionIdentifier === MESSAGE_REPLY_ACTION;
}

// What was last handed to iOS. Keyed on the words, not the language: the
// language can switch before its pack of these strings has downloaded, and
// keying on the language then left a Turkish phone with the English
// "New message on Riftn" on its lock screen for good.
let registeredCopy: string | null = null;

export async function registerMessageReplyCategory(): Promise<void> {
  const copy = {
    reply: translateCopy('quickReply.reply', { defaultValue: 'Reply' }),
    send: translateCopy('quickReply.send', { defaultValue: 'Send' }),
    placeholder: translateCopy('quickReply.placeholder', { defaultValue: 'Write a reply…' }),
    hiddenPreview: translateCopy('quickReply.hiddenPreview', { defaultValue: 'New message on Riftn' }),
  };
  const key = JSON.stringify(copy);
  if (registeredCopy === key) return;
  registeredCopy = key;
  try {
    await setCategoryInTurn(
      MESSAGE_REPLY_CATEGORY,
      [
        {
          identifier: MESSAGE_REPLY_ACTION,
          buttonTitle: copy.reply,
          textInput: {
            submitButtonTitle: copy.send,
            placeholder: copy.placeholder,
          },
          options: {
            opensAppToForeground: Platform.OS === 'android',
            isAuthenticationRequired: true,
          },
        },
      ],
      { previewPlaceholder: copy.hiddenPreview },
    );
  } catch (error) {
    registeredCopy = null;
    logger.warn('Could not register the message reply category', error as any);
  }
}

i18n.on?.('languageChanged', () => { void registerMessageReplyCategory(); });
// A language pack that lands after the switch brings these words with it.
const watchPacks = () => i18n.store?.on?.('added', () => { void registerMessageReplyCategory(); });
if (i18n.store) watchPacks(); else i18n.on?.('initialized', watchPacks);

/** Each reply is sent once, even when the same response is replayed on launch. */
function claim(id: string): boolean {
  const seen = (storage.getString(HANDLED_KEY) || '').split('\n').filter(Boolean);
  if (seen.includes(id)) return false;
  storage.set(HANDLED_KEY, [...seen.slice(-19), id].join('\n'));
  return true;
}

async function tellNotSent(target?: { conversationId: string; recipient: string }): Promise<void> {
  const title = translateCopy('quickReply.failedTitle', { defaultValue: "Your reply wasn't sent" });
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body: target ? translateCopy('quickReply.failedBody', { defaultValue: 'Tap to open the chat and send it there.' }) : undefined,
        data: target ? {
          type: 'new_message', category: 'messages', pushOnly: true, ...target, deepLink: `/dm/${target.conversationId}`,
        } : {},
        sound: 'default',
      },
      trigger: null,
    });
  } catch {
    if (Platform.OS === 'android') ToastAndroid.show(title, ToastAndroid.LONG);
  }
}

/** Sends the words typed into a notification's Reply box. Returns true when it was a reply. */
export async function handleReplyResponse(response: Notifications.NotificationResponse | null | undefined): Promise<boolean> {
  if (!response || !isReplyAction(response)) return false;
  const notification = response.notification;
  const id = notification?.request?.identifier;
  const words = response.userText;
  const data = readNotificationData(notification);
  if (typeof words !== 'string' || !words.trim()) return true;
  try {
    if (id && !claim(id)) return true;
  } catch {
    // Without a receipt the same reply could be sent again on launch.
    await tellNotSent();
    return true;
  }

  const linked = typeof data?.deepLink === 'string' ? data.deepLink.match(/^\/dm\/([\w-]+)(?:[?#]|$)/)?.[1] : undefined;
  const conversationId = data?.conversationId ?? linked;
  if (!id || data?.type !== 'new_message' || (data.conversationType && data.conversationType !== 'dm')
    || typeof data.recipient !== 'string' || !data.recipient.trim()
    || typeof conversationId !== 'string' || !/^[\w-]+$/.test(conversationId)
    || (linked && linked !== conversationId)) {
    await tellNotSent();
    return true;
  }
  const recipient = data.recipient.toLowerCase();

  try {
    // Loaded on first use: keeps the chat and key code off the launch path.
    const { sendQuickReply } = require('../../libs/quick-reply') as typeof import('../../libs/quick-reply');
    await sendQuickReply({
      conversationId, text: words, recipient,
      actorAddress: typeof data.actorAddress === 'string' ? data.actorAddress : undefined,
    });
  } catch (error) {
    if ((error as { unsafeTarget?: boolean } | null)?.unsafeTarget) {
      await tellNotSent();
      return true;
    }
    try {
      keepReply(recipient, conversationId, words);
    } catch {
      logger.warn('Could not save the reply draft');
    }
    await tellNotSent({ conversationId, recipient });
    return true;
  }
  void Notifications.dismissNotificationAsync(id).catch(() => undefined);
  return true;
}

// Listen as soon as this file loads, before any screen exists: an iPhone wakes
// the app in the background for a reply and the screens never mount.
let listening = false;
export function listenForReplies(): void {
  if (listening) return;
  listening = true;
  try {
    Notifications.addNotificationResponseReceivedListener((response) => {
      if (isReplyAction(response)) void handleReplyResponse(response);
    });
    // A reply that woke the app arrived before the listener existed.
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => (isReplyAction(response) ? handleReplyResponse(response) : false))
      .catch(() => undefined);
  } catch (error) {
    logger.warn('Could not listen for notification replies', error as any);
  }
}
