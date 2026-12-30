/**
 * Generated event covers
 * ======================
 * An event without a picture gets a Riftn banner drawn in code from its own
 * details: title, date, place and host. Every choice comes from a hash of the
 * event id, so an event always has the same banner, and web (src/lib/event-cover.ts) draws the
 * same one from the same maths.
 *
 * The look is the house banner (see the banner guide in the web repo):
 * strictly monochrome, a smoky backdrop, a chrome headline on the left, the
 * white Riftn logo in the bottom corner and one chrome object that suits the
 * event, bleeding off the right and bottom edges.
 *
 * Keep in sync with riftn-web/src/lib/event-cover.ts.
 */

import { coverHero, drawCover, formatPart, type DrawnCover } from './cover-art';

export interface EventCoverSource {
  id?: string | null;
  title?: string | null;
  location?: string | null;
  starts_at?: string | null;
  creator_username?: string | null;
}

/** `locale` picks the language of the date (undefined = the device's). */
export function buildEventCover(event: EventCoverSource, locale?: string): DrawnCover {
  const at = event.starts_at ? new Date(event.starts_at) : null;
  const date = at && !Number.isNaN(at.getTime()) ? at : null;
  const place = (event.location || '').trim();
  return {
    ...drawCover(event.id || event.title || 'riftn-event', coverHero(event.title, 'calendar')),
    title: (event.title || '').trim(),
    day: date ? formatPart(date, { day: 'numeric', month: 'short' }, '', locale) : '',
    when: date
      ? `//${formatPart(date, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, '', locale)}`
      : '',
    facts: [
      ['where', /^(https?:|www\.)/i.test(place) ? '' : place],
      ['host', event.creator_username ? `@${event.creator_username.replace(/^@/, '')}` : ''],
    ].filter(([, value]) => value) as DrawnCover['facts'],
  };
}
