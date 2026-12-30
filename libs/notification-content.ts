import { formatCount } from "./format-count";
import { timesText } from "./earnings-insights";
import { personName } from "../libs/person-name";

// Older language packs include a party popper. Remove it from the template
// before inserting a title or tier, which may contain the same character.
export function notificationCelebration(
  t: (key: string, options?: any) => string,
  key: string,
  values: { title?: string; tier?: string; defaultValue?: string } = {},
): string {
  const template = t(key, { skipInterpolation: true, defaultValue: values.defaultValue });
  return template.replace(/^🎉\s*|\s*🎉$/gu, '')
    .replace(/{{\s*(title|tier)\s*}}/g, (_, field: 'title' | 'tier') => values[field] ?? '');
}

// The numbered English milestone comes preformatted, bypassing the locale
// template. Only remove its known prefix, never emoji in arbitrary previews.
export function notificationDisplayText(type: string, content: string): string {
  return type === 'video_milestone'
    ? content.replace(/^🎉\s+(?=Your post reached (?:\d|a new milestone))/, '')
    : content;
}

type NotificationContent = {
  type: string;
  actorUsername?: string;
  actorAddress?: string;
  actor?: { displayName?: string; username?: string };
  content?: string;
  customReferenceTitle?: string;
  commentPreview?: string;
  commentId?: number | string;
  reaction?: string;
  amount?: number;
  currency?: string;
  aggregatedCount?: number;
  latestActorNames?: string[];
  /**
   * Badge lending rows carry the loan itself here: which tier was lent, which
   * end of it the reader was on, and why it ended. The tier has to come off the
   * row rather than off the account — the sentence has to keep saying what was
   * lent long after the loan ended and the balance moved on.
   */
  metadata?: {
    tier?: string;
    previousTier?: string;
    role?: 'grantor' | 'grantee';
    reason?: string;
    /** Where a mention was made: 'post', 'comment', 'live_chat' or 'public_chat'. */
    mentionContext?: string;
    [key: string]: unknown;
  };
};

/**
 * One grouped row per community chat (backend community-chat-notification.service.ts):
 * "James sent a message in X", "James and Charlie sent messages in X",
 * "James + 2 others sent messages in X". Whoever spoke first leads.
 */
function communityChatSentence(item: NotificationContent, t: (key: string, options?: any) => string): string | null {
  const meta = item.metadata as { senders?: { n: string }[]; senderCount?: number; communityName?: string } | undefined;
  const senders = meta?.senders || [];
  const name = senders[0]?.n || item.actorUsername || item.latestActorNames?.[0];
  if (!name) return null;
  const count = Math.max(meta?.senderCount || 0, senders.length, item.aggregatedCount || 0, 1);
  const community = meta?.communityName || '';
  if (count === 1) {
    return t('notifications.communityChatOne', { name, community, defaultValue: '{{name}} sent a message in {{community}}' });
  }
  if (count === 2) {
    const second = senders[1]?.n || item.latestActorNames?.[1] || '';
    return t('notifications.communityChatTwo', { name, second, community, defaultValue: '{{name}} and {{second}} sent messages in {{community}}' });
  }
  return t('notifications.communityChatMany', { name, others: count - 1, community, defaultValue: '{{name}} + {{others}} others sent messages in {{community}}' });
}

/** Plain "{{name}} did X" rows: type to its sentence key. */
const SENTENCE_KEYS: Record<string, string> = {
  like: 'reactionInfo.reactedPost',
  comment: 'notifications.commentedPost',
  comment_reply: 'notifications.repliedComment',
  creator_comment_reply: 'notifications.repliedComment',
  new_message: 'reactionInfo.newMessage',
  fraction_offer: 'notifications.custom.fractionOffer',
  fraction_offer_accepted: 'notifications.custom.fractionOfferAccepted',
  fraction_offer_rejected: 'notifications.custom.fractionOfferRejected',
  fraction_purchased: 'notifications.custom.fractionPurchased',
  fraction_gift: 'notifications.custom.fractionGift',
  story_like: 'notifications.custom.storyLiked',
  story_mention: 'notifications.custom.storyMention',
  comment_like: 'notifications.likedComment',
  following: 'notifications.startedFollowing',
  subscription: 'notifications.subscribedPlan',
  ppv_purchase: 'notifications.purchasedContent',
  livestream_start: 'notifications.startedStreaming',
  creator_post: 'notifications.creatorPosted',
  repost: 'reactionInfo.repostedPost',
  quote: 'reactionInfo.quotedPost',
  mention: 'reactionInfo.mentionedYou',
  follow_request: 'reactionInfo.followRequest',
  follow_request_accepted: 'reactionInfo.followAccepted',
  signal_flare: 'reactionInfo.signalFlare',
  coauthor_invite: 'notifications.coAuthorInvite',
  coauthor_accepted: 'notifications.coAuthorAccepted',
};

const fractionTradeTypes = new Set([
  'fraction_sold', 'fraction_purchased', 'fraction_offer', 'fraction_offer_accepted',
  'fraction_offer_rejected', 'fraction_delivered', 'fraction_settled',
]);

/** 500000 reads "500,000". */
export function groupedAmount(amount: number | string | undefined): string {
  const n = Number(amount);
  return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 8 }) : String(amount ?? '');
}

function fractionSaleContent(
  item: Pick<NotificationContent, 'type' | 'content'>,
  t: (key: string, options?: any) => string,
): string | null {
  if (!fractionTradeTypes.has(item.type) || !item.content) return null;
  // Older sales have no fixed wording. Offer and fulfillment rows can also contain balances.
  const sale = item.type === 'fraction_sold' || item.type === 'fraction_purchased';
  const pattern = sale
    ? /(\b)(\d+(?:[.,]\d+)*)\s+\$?DHB\b/g
    : /(\b(?:paid|pay|for|offer of|offered|at)\s+)(\d+(?:[.,]\d+)*)\s+\$?DHB\b/gi;
  const text = item.content.replace(pattern, (_, prefix, amount) =>
    prefix + t('notifications.tokenAmount', { amount }),
  );
  return text === item.content ? null : text;
}

/** A spike or dip in earnings or views, for somebody who asked to be told. Null (the server's English) when a field is missing. */
function earningsAlertContent(item: NotificationContent, t: (key: string, options?: any) => string, language: string): string | null {
  const { swing, metric, pct, date } = item.metadata ?? {};
  if (typeof pct !== 'number' || typeof date !== 'string') return null;
  const earned = metric === 'earned';
  if (swing === 'down') {
    const below = { pct: Math.abs(pct) };
    return earned
      ? t('earningsInsights.pushDownEarned', { defaultValue: 'Your earnings are {{pct}}% below your usual over the last 3 days', ...below })
      : t('earningsInsights.pushDownViews', { defaultValue: 'Your views are {{pct}}% below your usual over the last 3 days', ...below });
  }
  const up = { times: timesText(pct), day: new Date(`${date}T12:00:00Z`).toLocaleDateString(language, { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }) };
  return earned
    ? t('earningsInsights.pushUpEarned', { defaultValue: 'You earned {{times}} your usual day on {{day}}', ...up })
    : t('earningsInsights.pushUpViews', { defaultValue: 'Your posts got {{times}} your usual views on {{day}}', ...up });
}

/** Translate event wording at render time; leave names and custom messages intact. */
export function localizedNotificationContent(
  item: NotificationContent,
  t: (key: string, options?: any) => string,
  /** The app's language. The server's milestone sentence names the number but is English. */
  language = 'en',
): string | null {
  if (item.type === 'system' && item.metadata?.kind === 'team_invite') {
    // Older invitations only included the sender's handle in the English copy.
    const sender = typeof item.metadata.ownerUsername === 'string'
      ? item.metadata.ownerUsername : item.content?.match(/^@([^\s]+) invited you /)?.[1];
    const title = t('teamAccess.title', { defaultValue: 'Team' });
    const invites = t('teamAccess.invitesHeading', { defaultValue: 'Invites for you' });
    return sender ? `${title} · ${invites} · @${sender}` : `${title} · ${invites}`;
  }

  if (item.type === 'system' && item.metadata?.kind === 'earnings_alert') return earningsAlertContent(item, t, language);

  if (item.type === 'video_milestone') {
    return language.startsWith('en') && item.content
      ? notificationDisplayText(item.type, item.content)
      : notificationCelebration(t, 'notifications.postMilestone');
  }
  // Climbing a rung has no actor — nobody did it to the reader — so it is
  // answered above the guard below, which exists to hand anything without a
  // name back to the server's own English sentence.
  if (item.type === 'badge_tier_up') {
    return notificationCelebration(t, 'notifications.badgeTierUp', {
      tier: item.metadata?.tier || t('notifications.badgeGenericTier'),
    });
  }
  // Losing the last rung is a different sentence, not the same one with an
  // empty tier in it — so the row carries no tier at all in that case, and
  // the absence is what picks the wording.
  if (item.type === 'badge_tier_down') {
    return item.metadata?.tier
      ? t('notifications.badgeTierDown', { tier: item.metadata.tier })
      : t('notifications.badgeTierLost');
  }
  if (item.type === 'community_chat') return communityChatSentence(item, t);
  const name = item.actor?.displayName || item.actorUsername || item.actor?.username || item.latestActorNames?.[0] || item.actorAddress
    // Somebody who tips without their name.
    || (item.type === 'tip' ? t('digest.someone', { defaultValue: 'Someone' }) : '');
  if (!name) return fractionSaleContent(item, t);
  const count = item.aggregatedCount ?? 1;
  const multipleActors = count > 1 && (item.type === 'following' || new Set(item.latestActorNames).size > 1);
  const actor = multipleActors
    ? t('notifications.nameAndOthers', {
      name,
      others: count - 1 === 1 ? t('notifications.oneOther') : t('notifications.nOthers', { count: count - 1 }),
    })
    : name;
  if (count > 1 && !multipleActors && item.type === 'like') {
    return t('notifications.likedPosts', { name, count });
  }
  if (item.type === 'comment_like' && item.commentPreview) {
    return t('notifications.likedCommentPreview', { name: actor, preview: item.commentPreview });
  }
  if (item.type === 'following' && item.content?.toLowerCase().includes('requested')) {
    return t('reactionInfo.followRequest', { name: actor });
  }
  if (item.type === 'story_comment') {
    // The comment itself rides along, the way the push shows it.
    const sentence = t(item.metadata?.reply ? 'notifications.custom.storyCommentReply' : 'notifications.custom.storyComment', { name: actor });
    const said = item.commentPreview?.trim();
    return said ? `${sentence}: “${said}”` : sentence;
  }
  // Joined through the reader's invite link. A brand new account often has
  // no handle yet, so a bare address is shortened rather than shown whole.
  if (item.type === 'affiliate_joined') {
    const who = personName(item.actor, '') || personName({ username: item.actorUsername }, name);
    return t('notifications.custom.affiliateJoined', { name: who });
  }
  if (item.type === 'work_application_reply') {
    const sentence = t('notifications.repliedComment', { name: actor });
    return item.customReferenceTitle ? `${sentence} “${item.customReferenceTitle}”` : sentence;
  }
  if (item.type === 'card_trade') {
    const stage = item.metadata?.stage;
    if (stage === 'accepted') return t('cards.notifyAccepted', { name: actor, defaultValue: '{{name}} accepted your card trade' });
    if (stage === 'declined') return t('cards.notifyDeclined', { name: actor, defaultValue: '{{name}} declined your card trade' });
    return t('cards.notifyOffer', { name: actor, defaultValue: '{{name}} wants to trade cards with you' });
  }
  if (item.type === 'card_set') {
    const size = Number(item.metadata?.size) || 0;
    return size > 0
      ? t('cards.notifySetSized', { name: actor, size: formatCount(size), defaultValue: "You completed {{name}}'s card set ({{size}} cards)" })
      : t('cards.notifySet', { name: actor, defaultValue: "You completed {{name}}'s card set" });
  }
  // Badge lending. Four sentences from three types, because one of them — a
  // loan ending — is the same event read from opposite ends, and a loan that
  // lapsed on a sell-down was nobody's decision to explain.
  if (item.type.startsWith('badge_deleg')) {
    const tier = item.metadata?.tier || t('notifications.badgeGenericTier');
    if (item.type === 'badge_delegated') return t('notifications.badgeLent', { name: actor, tier });
    if (item.type === 'badge_delegation_changed') {
      return t('notifications.badgeLoanRetiered', { name: actor, tier });
    }
    const lapsed = item.metadata?.reason === 'slots' || item.metadata?.reason === 'unbadged';
    if (item.metadata?.role === 'grantor') {
      return lapsed
        ? t('notifications.badgeLoanDropped', { name: actor, tier })
        : t('notifications.badgeHandedBack', { name: actor, tier });
    }
    return lapsed
      ? t('notifications.badgeLoanLapsed', { name: actor, tier })
      : t('notifications.badgeTakenBack', { name: actor, tier });
  }
  if (item.type === 'tip') {
    const amount = item.amount
      ? ` ${item.currency && item.currency !== 'DHB' ? `${groupedAmount(item.amount)} ${item.currency}` : t('notifications.tokenAmount', { amount: groupedAmount(item.amount) })}`
      : '';
    return t('notifications.tippedYou', { name: actor }) + amount;
  }
  if (item.type === 'mention') {
    // Where the reader was named, as the web row says it.
    const where = item.metadata?.mentionContext;
    if (where === 'bio') return t('notifications.custom.bioMention', { name: actor });
    const mentionKey = where === 'live_chat'
      ? 'reactionInfo.mentionedYouLiveChat'
      : where === 'public_chat'
        ? 'reactionInfo.mentionedYouPublicChat'
        : where === 'comment' || item.commentId
          ? 'reactionInfo.mentionedYouComment'
          : 'reactionInfo.mentionedYouPost';
    return t(mentionKey, { name: actor });
  }
  const key = SENTENCE_KEYS[item.type];
  return key ? t(key, { name: actor }) : fractionSaleContent(item, t);
}
