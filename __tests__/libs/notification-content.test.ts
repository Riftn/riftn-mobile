import { acceptedFollowRows } from '../../libs/accepted-follow-requests';
import { createInstance } from 'i18next';
import en from '../../i18n/locales/en.json';
import tr from '../../i18n/locales/tr.json';
import { localizedNotificationContent, notificationCelebration, notificationDisplayText } from '../../libs/notification-content';

describe('notification content', () => {
  const translate = (language: string) => {
    const instance = createInstance();
    instance.init({ lng: language, fallbackLng: 'en', resources: { en: { translation: en }, tr: { translation: tr } } });
    return instance.t.bind(instance);
  };
  it('groups the digits of a big tip', () => {
    expect(localizedNotificationContent({ type: 'tip', actorUsername: 'Jad', amount: 500000, currency: 'DHB' }, translate('en'))).toContain('500,000 tokens');
  });

  it('says Someone for a tip whose sender is not named', () => {
    expect(localizedNotificationContent({ type: 'tip', content: 'x', amount: 25 } as never, translate('en'))).toMatch(/^Someone .*25/);
  });
  it('says what a spike or dip was, and leaves a broken one to the server', () => {
    const alert = (metadata: Record<string, unknown>) => localizedNotificationContent({ type: 'system', content: 'x', metadata: { kind: 'earnings_alert', ...metadata } }, translate('en'));
    expect(alert({ swing: 'up', metric: 'earned', pct: 212, date: '2026-12-22' })).toBe('You earned 3.1x your usual day on Tuesday, Dec 22');
    expect(alert({ swing: 'down', metric: 'views', pct: -38, date: '2026-12-22' })).toBe('Your views are 38% below your usual over the last 3 days');
    expect(alert({ swing: 'up', metric: 'earned' })).toBeNull();
  });
  it('keeps the original request as a normal follow only after that request is accepted', () => {
    const row = {
      _id: 'original', id: 'original', actorUsername: 'Araf', type: 'follow_request',
      createdAt: '2026-01-01', read: true, content: 'Araf requested to follow you',
      metadata: { followId: 'req', action: 'follow_request', deepLink: '/profile/Araf' },
    } as unknown as Parameters<typeof acceptedFollowRows>[0][number];
    const accepted = new Set(['req']);
    const [follow] = acceptedFollowRows([row], accepted);
    expect(follow).toEqual({ ...row, type: 'following', content: '', metadata: { deepLink: '/profile/Araf' } });
    expect(localizedNotificationContent(follow, translate('en'))).toContain('started following');
    expect(acceptedFollowRows([row], new Set(['other']))).toEqual([row]);
    expect(acceptedFollowRows([], accepted)).toEqual([]);
    expect(acceptedFollowRows([row, row], accepted)).toEqual([follow]);
    const server = { ...follow, _id: 'server', metadata: { followId: 'req' } };
    expect(acceptedFollowRows([row, server], accepted)).toEqual([server]);
  });

  it('removes the numbered milestone decoration only from the system sentence', () => {
    const text = '🎉 Your post reached 1,000 likes!';
    expect(notificationDisplayText('video_milestone', text)).toBe('Your post reached 1,000 likes!');
    expect(notificationDisplayText('video_milestone', '🎉 A custom title')).toBe('🎉 A custom title');
    for (const type of ['comment', 'new_message', 'system', 'like', 'repost', 'following']) {
      expect(notificationDisplayText(type, text)).toBe(text);
    }
  });

  it('keeps emoji in social display names, reactions and comment previews', () => {
    const t = translate('en');
    const actor = { displayName: '🎉 Jo 🔥' };
    for (const type of ['like', 'following', 'repost']) {
      const row = Object.freeze({ type, actor, reaction: 'hot' });
      const sentence = localizedNotificationContent(row, t)!;
      expect(sentence).toContain(actor.displayName);
      expect(sentence.replace(actor.displayName, '')).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(row.reaction).toBe('hot');
    }
    const commentPreview = '🎉 Keep this 🔥';
    expect(localizedNotificationContent({ type: 'comment_like', actor, commentPreview }, t)).toContain(commentPreview);
  });

  it('removes only template decorations and keeps user emoji and literal replacement text', () => {
    const t = translate('en');
    const title = '🎉 $& {{tier}} 🎉';
    expect(notificationCelebration(t, 'notifications.custom.featureShipped', { title }))
      .toBe(`Your request “${title}” shipped`);
    expect(notificationCelebration(t, 'notifications.postMilestone')).toBe('Your post reached a new milestone');
    expect(localizedNotificationContent({ type: 'badge_tier_up', metadata: { tier: 'Whale 🎉' } }, t))
      .toBe("You're now a Whale 🎉");
  });

  it('renders Turkish event wording without altering the actor name', () => {
    const value = localizedNotificationContent({ type: 'like', actorUsername: 'Araf', content: 'Araf liked your post' }, translate('tr'));
    expect(value).toContain('Araf');
    expect(value).not.toContain('liked your post');
    expect(value).not.toContain('reactionInfo.');
  });
  it('joins a grouped like as "name and N others" (Requests debc4c69)', () => {
    expect(localizedNotificationContent({ type: 'like', actor: { displayName: 'main character' } as any, aggregatedCount: 3, latestActorNames: ['fixit', 'hiphopkwame', 'mrmc'] }, translate('en')))
      .toBe('main character and 2 others reacted');
  });
  it('preserves comment previews and payment amounts', () => {
    expect(localizedNotificationContent({ type: 'comment_like', actorUsername: 'Araf', commentPreview: 'hello' }, translate('en'))).toContain('"hello"');
    expect(localizedNotificationContent({ type: 'tip', actorUsername: 'Araf', amount: 20, currency: 'DHB' }, translate('en'))).toContain('20 tokens');
  });
  it('localizes only the payment unit in a fraction sale', () => {
    const content = 'DHB bought fractions for 1,250.50 DHB';
    const item = { type: 'fraction_sold', content };
    expect(localizedNotificationContent(item, translate('en')) ?? content)
      .toBe('DHB bought fractions for 1,250.50 tokens');
    expect(localizedNotificationContent({ type: 'fraction_purchased', content: 'Sold for 20 $DHB' }, translate('tr')))
      .toBe('Sold for 20 token');
    expect(localizedNotificationContent({ ...item, content: 'Sold for 20 USDC' }, translate('en')) ?? 'Sold for 20 USDC')
      .toBe('Sold for 20 USDC');
    expect(localizedNotificationContent({ ...item, type: 'system' }, translate('en'))).toBeNull();
  });
  it.each([
    ['fraction_purchased', 'Paid 1.25 DHB for 5 fractions', 'Paid 1.25 tokens for 5 fractions'],
    ['fraction_offer', 'Made an offer of 12 DHB/fraction for 20 fractions', 'Made an offer of 12 tokens/fraction for 20 fractions'],
    ['fraction_offer_accepted', 'Accepted an offer for 140 DHB', 'Accepted an offer for 140 tokens'],
    ['fraction_offer_rejected', 'Declined an offer for 140 DHB', 'Declined an offer for 140 tokens'],
    ['fraction_delivered', 'Please pay 4 DHB to complete the trade', 'Please pay 4 tokens to complete the trade'],
    ['fraction_settled', 'Trade settled for 140 DHB', 'Trade settled for 140 tokens'],
    ['fraction_settled', '12 DHB settled for 4 DHB. Balance: 8 DHB', '12 DHB settled for 4 tokens. Balance: 8 DHB'],
  ])('keeps the price and quantity in %s without an actor', (type, content, expected) => {
    expect(localizedNotificationContent({ type, content }, translate('en'))).toBe(expected);
  });
  it.each([
    ['fraction_purchased', 'Paid 1.25 DHB for 5 fractions', 'fractionPurchased'],
    ['fraction_offer', 'Made an offer of 12 DHB/fraction for 20 fractions', 'fractionOffer'],
    ['fraction_offer_accepted', 'Accepted an offer for 140 DHB', 'fractionOfferAccepted'],
    ['fraction_offer_rejected', 'Declined an offer for 140 DHB', 'fractionOfferRejected'],
  ])('uses the translated %s sentence when the actor is known', (type, content, key) => {
    const item = { type, content, actorUsername: 'Araf' };
    for (const language of ['en', 'tr']) {
      const t = translate(language);
      expect(localizedNotificationContent(item, t)).toBe(t(`notifications.custom.${key}`, { name: 'Araf' }));
    }
  });
  it.each([
    ['fraction_sold', 'Sold for 20 DHB', 'Sold for 20 tokens'],
    ['fraction_delivered', 'Please pay 4 DHB to complete the trade', 'Please pay 4 tokens to complete the trade'],
    ['fraction_settled', 'Trade settled for 140 DHB', 'Trade settled for 140 tokens'],
  ])('keeps the price in %s with an actor and no sentence template', (type, content, expected) => {
    expect(localizedNotificationContent({ type, content, actorUsername: 'DHB' }, translate('en'))).toBe(expected);
  });
  it('keeps the formatted offer price in the reader’s language', () => {
    const item = { type: 'fraction_offer', content: 'DHB offered 1,25 $DHB/fraction' };
    expect(localizedNotificationContent(item, translate('tr'))).toBe('DHB offered 1,25 token/fraction');
  });
  it('leaves free trades, identifiers and unrelated messages alone', () => {
    const t = translate('en');
    for (const content of ['Transferred for free', 'Trade #12 DHB', 'Order 4 DHB_ID', 'Balance: 4 DHB']) {
      expect(localizedNotificationContent({ type: 'fraction_delivered', content }, t)).toBeNull();
    }
    expect(localizedNotificationContent({ type: 'system', content: 'Paid 4 DHB' }, t)).toBeNull();
  });
  it('keeps follow requests distinct from accepted follows', () => {
    expect(localizedNotificationContent({ type: 'following', actorUsername: 'Araf', content: 'Araf requested to follow you' }, translate('en'))).toContain('requested');
  });
  it('does not invent other actors for repeated reactions by one person', () => {
    const value = localizedNotificationContent({ type: 'like', actorUsername: 'Araf', aggregatedCount: 4, latestActorNames: ['Araf'] }, translate('en'));
    expect(value).toBe('Araf reacted to 4 posts');
    expect(value).not.toContain('others');
  });
  it('leaves custom content to its existing renderer', () => {
    expect(localizedNotificationContent({ type: 'system', content: 'Maintenance' }, translate('en'))).toBeNull();
  });
  // The server's message row never carries the message itself, only an
  // English "sent you a message on DeHub", so the reader's language wins.
  it('says a message arrived in the reader\'s language', () => {
    const value = localizedNotificationContent({ type: 'new_message', actorUsername: 'Araf', content: 'Araf sent you a message on DeHub' }, translate('tr'));
    expect(value).toContain('Araf');
    expect(value).not.toContain('DeHub');
    expect(value).not.toContain('sent you a message');
  });
  it('keeps the English milestone with its number, and translates it otherwise', () => {
    const item = { type: 'video_milestone', content: '🎉 Your post reached 100 likes!' };
    expect(localizedNotificationContent(item, translate('en'), 'en')).toBe('Your post reached 100 likes!');
    expect(localizedNotificationContent(item, translate('tr'), 'tr')).not.toContain('Your post');
  });

  it('says where a mention was made', () => {
    const en = translate('en');
    expect(localizedNotificationContent({ type: 'mention', actorUsername: 'Araf', metadata: { mentionContext: 'live_chat' } }, en)).toBe('Araf mentioned you in live chat');
    expect(localizedNotificationContent({ type: 'mention', actorUsername: 'Araf', metadata: { mentionContext: 'public_chat' } }, en)).toBe('Araf mentioned you in public chat');
    expect(localizedNotificationContent({ type: 'mention', actorUsername: 'Araf', commentId: 3 }, en)).toBe('Araf mentioned you in a comment');
    expect(localizedNotificationContent({ type: 'mention', actorUsername: 'Araf' }, en)).toBe('Araf mentioned you in a post');
  });
});


describe('grouped community chat rows', () => {
  const t = (() => {
    const instance = createInstance();
    instance.init({ lng: 'en', resources: { en: { translation: en } } });
    return instance.t.bind(instance);
  })();
  const row = (names: string[]) => ({
    type: 'community_chat',
    actorUsername: names[0],
    metadata: { communityName: 'Riftn', senders: names.map((n, i) => ({ a: `0x${i}`, n })), senderCount: names.length },
  });
  it('leads with whoever spoke first', () => {
    expect(localizedNotificationContent(row(['james']), t)).toBe('james sent a message in Riftn');
    expect(localizedNotificationContent(row(['james', 'charlie']), t)).toBe('james and charlie sent messages in Riftn');
    expect(localizedNotificationContent(row(['james', 'charlie', 'dana']), t)).toBe('james + 2 others sent messages in Riftn');
  });
  it('says a moment comment in the reader language with the comment itself', () => {
    const translate = (language: string) => {
      const instance = createInstance();
      instance.init({ lng: language, fallbackLng: 'en', resources: { en: { translation: en }, tr: { translation: tr } } });
      return instance.t.bind(instance);
    };
    expect(localizedNotificationContent({ type: 'story_comment', actorUsername: 'edit', commentPreview: 'harika' }, translate('tr')))
      .toBe('edit hikâyene yorum yaptı: “harika”');
    expect(localizedNotificationContent({ type: 'story_comment', actorUsername: 'edit', metadata: { reply: true } }, translate('en')))
      .toBe('edit replied to your comment on a story');
    expect(localizedNotificationContent({ type: 'story_like', actorUsername: 'edit' }, translate('tr'))).toBe('edit hikâyeni beğendi');
  });
});
