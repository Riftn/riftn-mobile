/**
 * Generated stage covers
 * ======================
 * A stage without an uploaded cover gets a poster drawn in code from its own
 * details: title, start time, host and status. Nothing is random at render
 * time — every choice comes from a hash of the stage id, so the same stage
 * always gets the same art on every device, and web (src/lib/stage-cover.ts)
 * draws the exact same poster from the same maths.
 *
 * The look is "Chrome Mic", built from Riftn's banner kit (the og-image and
 * guide banners): a smoky monochrome backdrop, grain, a dot grid, a hairline
 * frame, the RIFTN wordmark, a chrome title with //STATUS above it, and the 3D
 * chrome mic on the right. The only colour is the red dot on a live stage.
 *
 * Keep in sync with dehubweb/src/lib/stage-cover.ts.
 */

import type { TFunction } from 'i18next';
import { someone } from "../libs/person-name";
import { COVER_BACKGROUNDS, formatPart, hash, rng, type CoverSparkle } from './cover-art';

export interface StageCoverSource {
  id?: string | null;
  title?: string | null;
  host_username?: string | null;
  host_wallet_address?: string | null;
  scheduled_at?: string | null;
  started_at?: string | null;
  created_at?: string | null;
  ended_at?: string | null;
  /** 'scheduled' | 'live' | 'ended' (AudioSpace.status). */
  status?: string | null;
}

export type StageCoverStatus = 'upcoming' | 'live' | 'replay';

export interface StageCoverModel {
  /** One of COVER_BACKGROUNDS: a smoky backdrop from the brand kit. */
  background: string;
  /** Degrees the chrome mic leans; negative leans left. */
  tilt: number;
  /** A replay's mic faces the other way. */
  flip: boolean;
  sparkles: CoverSparkle[];
  /** Start date parts. Empty when the stage has no date. */
  day: string;
  month: string;
  weekday: string;
  time: string;
  /** Weekday, date and time in one, e.g. "Fri, Oct 23, 7:00 PM". */
  when: string;
  title: string;
  host: string;
  status: StageCoverStatus;
  /** `//LIVE` style line above the title. */
  statusTag: string;
  /** `when = …` or `length = …` after the host, or '' when there is nothing to say. */
  detail: string;
}

export function stageCoverDate(stage: StageCoverSource): Date | null {
  const raw = stage.scheduled_at || stage.started_at || stage.created_at;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function stageCoverStatus(stage: StageCoverSource): StageCoverStatus {
  if (stage.status === 'live') return 'live';
  if (stage.status === 'ended' || stage.ended_at) return 'replay';
  return 'upcoming';
}

/** Recording length in whole minutes, or 0 when it can't be told. */
function minutesLong(stage: StageCoverSource): number {
  if (!stage.started_at || !stage.ended_at) return 0;
  const ms = new Date(stage.ended_at).getTime() - new Date(stage.started_at).getTime();
  return Number.isFinite(ms) && ms > 0 ? Math.max(1, Math.round(ms / 60000)) : 0;
}

/** `t` words the cover; `locale` picks the language for the date (undefined = browser). */
export function buildStageCover(stage: StageCoverSource, t: TFunction, locale?: string): StageCoverModel {
  const seed = hash(stage.id || stage.title || 'dehub-stage');
  const next = rng(seed);

  const background = COVER_BACKGROUNDS[Math.floor(next() * COVER_BACKGROUNDS.length)];
  const tilt = Math.round(4 + next() * 8);
  const sparkles = [
    { x: 0.5 + next() * 0.12, y: 0.16 + next() * 0.12, size: 2.4 },
    { x: 0.9 + next() * 0.04, y: 0.3 + next() * 0.1, size: 1.4 },
  ];

  const date = stageCoverDate(stage);
  const upper = (s: string) => s.replace('.', '').toUpperCase();
  const day = date ? String(date.getDate()) : '';
  const month = date ? upper(formatPart(date, { month: 'short' }, '', locale)) : '';
  const weekday = date ? upper(formatPart(date, { weekday: 'short' }, '', locale)) : '';
  const time = date ? formatPart(date, { hour: 'numeric', minute: '2-digit' }, '', locale) : '';
  const when = date
    ? formatPart(date, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, '', locale)
    : '';

  const host = stage.host_username
    ? `@${stage.host_username}`
    : stage.host_wallet_address
      ? someone()
      : '';

  const status = stageCoverStatus(stage);
  const mins = minutesLong(stage);
  const statusTag = `//${t(status === 'live' ? 'stageCover.live' : status === 'replay' ? 'stageCover.replay' : 'stageCover.upcoming').toUpperCase()}`;
  const detail =
    status === 'replay'
      ? mins ? `length = ${t('stageCover.minutes', { minutes: mins })}` : ''
      : status === 'upcoming' && when ? `when = ${when}` : '';

  return {
    background,
    tilt: status === 'replay' ? -tilt : tilt,
    flip: status === 'replay',
    sparkles,
    day,
    month,
    weekday,
    time,
    when,
    title: (stage.title || '').trim(),
    host,
    status,
    statusTag,
    detail,
  };
}

/** Title size steps, as a fraction of the cover's width. */
export function stageCoverTitleScale(title: string): number {
  const n = title.length;
  if (n <= 16) return 0.084;
  if (n <= 30) return 0.064;
  if (n <= 48) return 0.052;
  return 0.039;
}
