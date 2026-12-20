/**
 * The Reply box on a message notification.
 *
 * The server sends one-to-one message pushes under the 'message_reply'
 * category; this file registers that category with a text field, so the
 * phone's own notification (lock screen, shade, banner) gets a Reply button.
 * expo-notifications already carries categories and text actions in the
 * installed builds, so this arrives with an app update, no store build.
 *
 * Handle responses delivered to this process without opening a screen.
 * Android cannot wake a stopped JS runtime through this listener alone.
 */
import * as Notifications from 'expo-notifications';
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
            opensAppToForeground: false,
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

async function tellNotSent(conversationId: string, recipient: string): Promise<void> {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: translateCopy('quickReply.failedTitle', { defaultValue: "Your reply wasn't sent" }),
        body: translateCopy('quickReply.failedBody', { defaultValue: 'Tap to open the chat and send it there.' }),
        data: { type: 'new_message', category: 'messages', recipient, conversationId, deepLink: `/dm/${conversationId}` },
        sound: 'default',
      },
      trigger: null,
    });
  } catch { /* nothing more to do */ }
}

/** Sends the words typed into a notification's Reply box. Returns true when it was a reply. */
export async function handleReplyResponse(response: Notifications.NotificationResponse | null | undefined): Promise<boolean> {
  if (!response || !isReplyAction(response)) return false;
  const notification = response.notification;
  const id = notification?.request?.identifier;
  const words = response.userText;
  const data = readNotificationData(notification);
  if (!id || typeof words !== 'string' || !words.trim() || data?.type !== 'new_message'
    || (data.conversationType && data.conversationType !== 'dm')
    || typeof data.recipient !== 'string' || !data.recipient.trim()) return true;
  const recipient = data.recipient.toLowerCase();
  const linked = typeof data.deepLink === 'string' ? data.deepLink.match(/^\/dm\/([\w-]+)(?:[?#]|$)/)?.[1] : undefined;
  const conversationId = data.conversationId ?? linked;
  if (typeof conversationId !== 'string' || !/^[\w-]+$/.test(conversationId)
    || (linked && linked !== conversationId)) return true;
  if (!claim(id)) return true;

  try {
    // Loaded on first use: keeps the chat and key code off the launch path.
    const { sendQuickReply } = require('../../libs/quick-reply') as typeof import('../../libs/quick-reply');
    await sendQuickReply({
      conversationId, text: words, recipient,
      actorAddress: typeof data.actorAddress === 'string' ? data.actorAddress : undefined,
    });
  } catch {
    keepReply(recipient, conversationId, words);
    await tellNotSent(conversationId, recipient);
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
