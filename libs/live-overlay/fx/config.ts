/**
 * What a creator saved about packs, motion, entrances, sequences, effects,
 * scenes and games: its shape, its limits, and how it travels.
 *
 * It rides inside the overlay the stream API already stores, two ways:
 *
 *   - a widget's look sits in that widget's own `settings`, as plain values
 *     beside the ones it always had. A client that predates packs ignores them
 *     and draws the widget as it always did.
 *   - everything about the whole overlay sits in one extra widget of kind
 *     `studio_fx`. Clients skip kinds they do not know, so an older one shows
 *     the creator's ordinary layout.
 *
 * Nothing read here is trusted. Every value is clamped or dropped, a newer
 * version than this client knows is left alone rather than half-understood,
 * and text cut short on the way is caught by its checksum.
 */
import type { OverlayRect, OverlayWidget } from '../types';
import { FX_KIND } from './kinds';
import { EASES, MOVES, PARTICLES, type EaseId, type MoveId, type ParticleId } from './motion';
import { PACKS, isPack, type PackId, type Skin } from './packs';
import { FONT_IDS, clamp, contrast, hash, mix, type FontId } from './pen';

export { FX_KIND };
export const FX_VERSION = 1;
const CHUNK = 400;
const MAX_CHUNKS = 60;

// ─── Reading values nobody vouched for ───────────────────────────────────────

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback);
const str = (v: unknown, max: number, fallback = '') => (typeof v === 'string' ? Array.from(v).slice(0, max).join('') : fallback);
const one = <T extends string>(v: unknown, all: readonly T[], fallback: T): T => (all.includes(v as T) ? (v as T) : fallback);
const list = <T>(v: unknown, max: number, read: (x: unknown) => T | null): T[] =>
  (Array.isArray(v) ? v : []).slice(0, max * 2).map(read).filter((x): x is T => x !== null).slice(0, max);
const color = (v: unknown): string | undefined => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined);
const idOf = (v: unknown): string | null => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : null);

// ─── A widget's look ─────────────────────────────────────────────────────────

/** A look a creator made: a pack with their own changes on top. */
export interface CreatorPack {
  id: string;
  name: string;
  base: PackId;
  look: Look;
}

/** Changes on top of a pack. Anything missing is the pack's own. */
export interface Look {
  enter?: MoveId;
  exit?: MoveId;
  ease?: EaseId;
  enterMs?: number;
  exitMs?: number;
  /** Seconds an alert stays, in ms. */
  holdMs?: number;
  particles?: ParticleId;
  /** How many particles, 0 to 1. */
  density?: number;
  font?: FontId;
  accent?: string;
  /** The plate's opacity, 0 to 1. */
  plate?: number;
  /** The whole widget's opacity, 0.2 to 1. */
  opacity?: number;
  scale?: number;
  shiftX?: number;
  shiftY?: number;
  /** How far and how hard it moves, 0 to 1.5. */
  power?: number;
  sound?: string;
  volume?: number;
  /** A picture of the creator's own, shown in place of the badge or plate art. */
  image?: string;
}

export function readLook(raw: unknown): Look {
  const v = obj(raw);
  const out: Look = {};
  const put = <K extends keyof Look>(k: K, value: Look[K] | undefined) => {
    if (value !== undefined) out[k] = value;
  };
  const n = (k: keyof Look, lo: number, hi: number) => (typeof v[k] === 'number' && Number.isFinite(v[k]) ? clamp(v[k] as number, lo, hi) : undefined);
  put('enter', MOVES.includes(v.enter as MoveId) ? (v.enter as MoveId) : undefined);
  put('exit', MOVES.includes(v.exit as MoveId) ? (v.exit as MoveId) : undefined);
  put('ease', EASES.includes(v.ease as EaseId) ? (v.ease as EaseId) : undefined);
  put('particles', PARTICLES.includes(v.particles as ParticleId) ? (v.particles as ParticleId) : undefined);
  put('font', FONT_IDS.includes(v.font as FontId) ? (v.font as FontId) : undefined);
  put('accent', color(v.accent));
  put('enterMs', n('enterMs', 120, 3000));
  put('exitMs', n('exitMs', 100, 2000));
  put('holdMs', n('holdMs', 2000, 20000));
  put('density', n('density', 0, 1));
  put('plate', n('plate', 0, 1));
  put('opacity', n('opacity', 0.2, 1));
  put('scale', n('scale', 0.5, 1.5));
  put('shiftX', n('shiftX', -0.5, 0.5));
  put('shiftY', n('shiftY', -0.5, 0.5));
  put('power', n('power', 0, 1.5));
  put('volume', n('volume', 0, 1));
  put('sound', typeof v.sound === 'string' && (isBuiltInSound(v.sound) || isCreatorMedia(v.sound)) ? v.sound : undefined);
  put('image', typeof v.image === 'string' && isCreatorMedia(v.image) ? v.image : undefined);
  return out;
}

const isBuiltInSound = (v: string) => /^[a-z][a-z-]{1,30}$/.test(v);

/**
 * Creator pictures and sounds are drawn on other people's screens, so only
 * files in the storage uploads go to are ever loaded: this project's public
 * media buckets, over https, with no query that could carry anything else.
 */
export function isCreatorMedia(url: string): boolean {
  return (
    url.length <= 300 &&
    /^https:\/\/[a-z0-9]{20}\.supabase\.co\/storage\/v1\/object\/public\/(community-media|feature-media|soundboard-sounds)\/[\w./-]+\.(png|webp|gif|webm|mp3|wav|ogg|m4a)$/i.test(url) &&
    !url.includes('..')
  );
}

export const isMovingMedia = (url: string) => /\.webm$/i.test(url);

/** The names a look goes by inside a widget's settings. */
const LOOK_KEYS: Array<[keyof Look, string]> = [
  ['enter', 'fxEnter'], ['exit', 'fxExit'], ['ease', 'fxEase'], ['enterMs', 'fxEnterMs'], ['exitMs', 'fxExitMs'], ['holdMs', 'fxHoldMs'],
  ['particles', 'fxParticles'], ['density', 'fxDensity'], ['font', 'fxFont'], ['accent', 'fxAccent'], ['plate', 'fxPlate'], ['opacity', 'fxOpacity'],
  ['scale', 'fxScale'], ['shiftX', 'fxShiftX'], ['shiftY', 'fxShiftY'], ['power', 'fxPower'], ['sound', 'fxSound'], ['volume', 'fxVolume'], ['image', 'fxImage'],
];

export function lookOf(settings: Record<string, unknown> | undefined): Look {
  const raw: Record<string, unknown> = {};
  for (const [k, name] of LOOK_KEYS) if (settings && name in settings) raw[k] = settings[name];
  return readLook(raw);
}

/** The settings with a look written in, dropping whatever went back to the pack's own. */
export function withLook(settings: Record<string, unknown>, look: Look): Record<string, unknown> {
  const out = { ...settings };
  const clean = readLook(look);
  for (const [k, name] of LOOK_KEYS) {
    if (clean[k] === undefined) delete out[name];
    else out[name] = clean[k];
  }
  return out;
}

/** Put a pack on a widget. A gift's own animation is kept unless this widget was picked for it. */
export function dress(w: OverlayWidget, pack: string | null, chosen: boolean): OverlayWidget {
  if (w.kind === 'media') return w;
  if (w.kind === 'tip_alert' && w.settings?.style !== 'banner') {
    if (!chosen || pack === null) return w;
    return { ...w, settings: { ...withPack(w.settings, pack), style: 'banner' } };
  }
  return { ...w, settings: withPack(w.settings ?? {}, pack) };
}

/** The settings wearing a pack, or none. A creator's own pack is named `my:<id>`. */
export function withPack(settings: Record<string, unknown>, pack: string | null): Record<string, unknown> {
  const out = { ...settings };
  if (pack === null) delete out.fxPack;
  else out.fxPack = pack;
  return out;
}

export const packOf = (settings: Record<string, unknown> | undefined): string | null => (typeof settings?.fxPack === 'string' ? settings.fxPack : null);

/** Everything needed to draw one widget. */
export interface Style extends Required<Omit<Look, 'sound' | 'image' | 'font' | 'accent' | 'holdMs'>> {
  skin: Skin;
  holdMs?: number;
  sound?: string;
  image?: string;
}

/** The finished style for a widget, or null when it wears no pack this client has. */
export function styleOf(settings: Record<string, unknown> | undefined, packs: readonly CreatorPack[] = []): Style | null {
  const name = packOf(settings);
  if (!name) return null;
  const mine = name.startsWith('my:') ? packs.find((x) => x.id === name.slice(3)) : undefined;
  const base = mine ? mine.base : name;
  if (!isPack(base)) return null;
  return resolve(PACKS[base], { ...mine?.look, ...lookOf(settings) });
}

export function resolve(skin: Skin, look: Look): Style {
  let s = skin;
  if (look.font && look.font !== skin.display) s = { ...s, display: look.font, size: FONT_SIZE[look.font] };
  if (look.accent) {
    // An accent that would vanish into the plate is moved until it can be seen.
    let accent = look.accent;
    const toward = contrast('#ffffff', s.base) > contrast('#000000', s.base) ? '#ffffff' : '#000000';
    for (let i = 0; i < 6 && contrast(accent, s.base) < 2.4; i++) accent = mix(accent, toward, 0.3);
    s = { ...s, accent, onAccent: contrast('#111114', accent) > contrast('#ffffff', accent) ? '#111114' : '#ffffff' };
  }
  return {
    skin: s,
    enter: look.enter ?? skin.enter,
    exit: look.exit ?? skin.exit,
    ease: look.ease ?? skin.ease,
    enterMs: look.enterMs ?? skin.enterMs,
    exitMs: look.exitMs ?? skin.exitMs,
    holdMs: look.holdMs,
    particles: look.particles ?? skin.particles,
    density: look.density ?? 0.5,
    plate: look.plate ?? skin.solid,
    opacity: look.opacity ?? 1,
    scale: look.scale ?? 1,
    shiftX: look.shiftX ?? 0,
    shiftY: look.shiftY ?? 0,
    power: look.power ?? 1,
    volume: look.volume ?? 0.6,
    sound: look.sound,
    image: look.image,
  };
}

const FONT_SIZE = Object.fromEntries(
  FONT_IDS.map((f) => [f, Object.values(PACKS).find((x) => x.display === f)?.size ?? 1]),
) as Record<FontId, number>;

// ─── The whole overlay's extras ──────────────────────────────────────────────

export const EFFECTS = ['freeze', 'shatter', 'lightning', 'distortion', 'snow', 'fireworks', 'emotes', 'spotlight', 'shake', 'stars'] as const;
export type EffectId = (typeof EFFECTS)[number];

export const MOMENTS = ['tip', 'follow', 'subscribe', 'giftSub', 'share', 'goal', 'hype', 'rule'] as const;
export type Moment = (typeof MOMENTS)[number];

export interface EffectTrigger {
  id: string;
  on: Moment;
  /** The smallest tip, the share of the goal in percent, or the hype level. */
  min: number;
  /** Which rule, when `on` is 'rule'. Empty means any. */
  rule: string;
  effect: EffectId;
}

export const TIERS = ['subscriber', 'supporter', 'vip', 'level'] as const;
export type Tier = (typeof TIERS)[number];

export interface Arrivals {
  on: boolean;
  tiers: Record<Tier, boolean>;
  /** Handles, lower case, without the @. */
  vips: string[];
  /** Loyalty points a viewer needs for a level entrance. */
  minPoints: number;
  cooldownMin: number;
  /** Arrivals this close together share one entrance. */
  groupSec: number;
  pack: PackId;
}

export const STEPS = ['title', 'effect', 'sound', 'spotlight'] as const;
export type StepKind = (typeof STEPS)[number];
export interface Step {
  kind: StepKind;
  /** Milliseconds after the step before it. */
  delayMs: number;
  /** The words, the effect, the sound, or the widget to light up. */
  value: string;
}
export interface Sequence {
  id: string;
  on: Moment;
  min: number;
  rule: string;
  /** Do not run again within this many seconds. */
  cooldownSec: number;
  steps: Step[];
  enabled: boolean;
}

export const SCENE_IDS = ['starting', 'chat', 'gameplay', 'interview', 'intermission', 'brb', 'ending'] as const;
export type SceneId = (typeof SCENE_IDS)[number];
export const SCENE_MOVES = ['fade', 'wipe', 'iris', 'blinds'] as const;
export type SceneMove = (typeof SCENE_MOVES)[number];
export interface SceneSetup {
  title: string;
  subtitle: string;
  /** Names on an interview, or lines on a schedule. */
  names: string[];
  minutes: number;
  move: SceneMove;
}
export interface Scenes {
  active: SceneId | null;
  /** When it went up, in epoch ms: what its countdown counts from. */
  since: number;
  pack: PackId;
  setups: Partial<Record<SceneId, SceneSetup>>;
}

export const GAMES = ['teams', 'discs', 'king', 'predict', 'boss', 'territory', 'race'] as const;
export type GameId = (typeof GAMES)[number];
export interface Game {
  id: GameId;
  /** The poll it is played on. A different poll is just a poll. King of the Stream needs none. */
  poll: string;
  /** The answer that came true, for a prediction. -1 until the creator says. */
  answer: number;
  /** Hits the boss can take. */
  hits: number;
}

export interface LayoutPreset {
  id: string;
  name: string;
  widgets: OverlayWidget[];
}

export interface Protect {
  on: boolean;
  landscape: OverlayRect;
  portrait: OverlayRect;
}

export interface StudioFx {
  v: number;
  packs: CreatorPack[];
  effects: { on: boolean; power: number; triggers: EffectTrigger[]; fire: { id: string; effect: EffectId; at: number } | null };
  arrivals: Arrivals;
  sequences: Sequence[];
  scenes: Scenes;
  game: Game | null;
  presets: LayoutPreset[];
  /** The part of the picture effects stay off: a face, a scoreboard. */
  protect: Protect;
}

export const MAX = { packs: 8, triggers: 10, sequences: 10, steps: 8, vips: 50, presets: 4, names: 4, presetWidgets: 20 } as const;

const DEFAULT_PROTECT: Protect = {
  on: false,
  landscape: { x: 0.36, y: 0.16, w: 0.28, h: 0.5 },
  portrait: { x: 0.2, y: 0.24, w: 0.6, h: 0.3 },
};

const readRect = (raw: unknown, fallback: OverlayRect): OverlayRect => {
  const r = obj(raw);
  const w = num(r.w, 0.03, 1, fallback.w);
  const h = num(r.h, 0.03, 1, fallback.h);
  return { w, h, x: num(r.x, 0, 1 - w, Math.min(fallback.x, 1 - w)), y: num(r.y, 0, 1 - h, Math.min(fallback.y, 1 - h)) };
};

export function readCreatorPack(raw: unknown): CreatorPack | null {
  const p = obj(raw);
  const id = idOf(p.id);
  if (!id || !isPack(p.base)) return null;
  return { id, name: str(p.name, 40).trim() || PACKS[p.base].id, base: p.base, look: readLook(p.look) };
}

const readTrigger = (raw: unknown): EffectTrigger | null => {
  const t = obj(raw);
  const id = idOf(t.id);
  if (!id || !MOMENTS.includes(t.on as Moment) || !EFFECTS.includes(t.effect as EffectId)) return null;
  return { id, on: t.on as Moment, min: num(t.min, 0, 1e9, 0), rule: str(t.rule, 60), effect: t.effect as EffectId };
};

const readStep = (raw: unknown): Step | null => {
  const s = obj(raw);
  if (!STEPS.includes(s.kind as StepKind)) return null;
  const kind = s.kind as StepKind;
  const value = str(s.value, kind === 'sound' ? 300 : 80);
  if (kind === 'effect' && !EFFECTS.includes(value as EffectId)) return null;
  if (kind === 'sound' && !isBuiltInSound(value) && !isCreatorMedia(value)) return null;
  return { kind, delayMs: num(s.delayMs, 0, 60_000, 0), value };
};

const readSequence = (raw: unknown): Sequence | null => {
  const s = obj(raw);
  const id = idOf(s.id);
  if (!id || !MOMENTS.includes(s.on as Moment)) return null;
  return {
    id,
    on: s.on as Moment,
    min: num(s.min, 0, 1e9, 0),
    rule: str(s.rule, 60),
    cooldownSec: num(s.cooldownSec, 0, 3600, 30),
    steps: list(s.steps, MAX.steps, readStep),
    enabled: s.enabled !== false,
  };
};

const readWidget = (raw: unknown): OverlayWidget | null => {
  const w = obj(raw);
  const id = typeof w.id === 'string' ? w.id.slice(0, 60) : '';
  const kind = typeof w.kind === 'string' && /^[a-z_]{2,40}$/.test(w.kind) ? w.kind : '';
  if (!id || !kind || kind === FX_KIND) return null;
  const full = { x: 0.1, y: 0.1, w: 0.3, h: 0.1 };
  const settings: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj(w.settings)).slice(0, 40)) {
    if (/^\w{1,40}$/.test(k) && k !== '__proto__' && (typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && v.length <= 600))) settings[k] = v;
  }
  return { id, kind, enabled: w.enabled !== false, z: num(w.z, -1000, 10_000, 0), landscape: readRect(w.landscape, full), portrait: readRect(w.portrait, full), settings };
};

export function emptyFx(): StudioFx {
  return readFx({});
}

export function readFx(raw: unknown): StudioFx {
  const r = obj(raw);
  const a = obj(r.arrivals);
  const tiers = obj(a.tiers);
  const e = obj(r.effects);
  const fire = obj(e.fire);
  const sc = obj(r.scenes);
  const setups = obj(sc.setups);
  const g = obj(r.game);
  const protect = obj(r.protect);
  const fireId = idOf(fire.id);
  const readSetup = (v: unknown): SceneSetup => {
    const s = obj(v);
    return {
      title: str(s.title, 60),
      subtitle: str(s.subtitle, 120),
      names: list(s.names, MAX.names, (n) => (typeof n === 'string' ? str(n, 40) : null)),
      minutes: num(s.minutes, 0, 120, 5),
      move: one(s.move, SCENE_MOVES, 'fade'),
    };
  };
  return {
    v: FX_VERSION,
    packs: list(r.packs, MAX.packs, readCreatorPack),
    effects: {
      on: e.on !== false,
      power: num(e.power, 0.2, 1, 0.7),
      triggers: list(e.triggers, MAX.triggers, readTrigger),
      fire: fireId && EFFECTS.includes(fire.effect as EffectId) ? { id: fireId, effect: fire.effect as EffectId, at: num(fire.at, 0, 1e14, 0) } : null,
    },
    arrivals: {
      on: a.on === true,
      tiers: { subscriber: tiers.subscriber !== false, supporter: tiers.supporter !== false, vip: tiers.vip !== false, level: tiers.level === true },
      vips: list(a.vips, MAX.vips, (v) => (typeof v === 'string' ? str(v, 40).trim().replace(/^@/, '').toLowerCase() || null : null)),
      minPoints: num(a.minPoints, 1, 1e9, 500),
      cooldownMin: num(a.cooldownMin, 0, 1440, 60),
      groupSec: num(a.groupSec, 1, 20, 4),
      pack: isPack(a.pack) ? a.pack : 'chrome',
    },
    sequences: list(r.sequences, MAX.sequences, readSequence),
    scenes: {
      active: SCENE_IDS.includes(sc.active as SceneId) ? (sc.active as SceneId) : null,
      since: num(sc.since, 0, 1e14, 0),
      pack: isPack(sc.pack) ? sc.pack : 'blackout',
      setups: Object.fromEntries(SCENE_IDS.filter((id) => setups[id]).map((id) => [id, readSetup(setups[id])])),
    },
    game: GAMES.includes(g.id as GameId)
      ? { id: g.id as GameId, poll: str(g.poll, 80), answer: num(g.answer, -1, 20, -1), hits: Math.round(num(g.hits, 1, 1e6, 50)) }
      : null,
    presets: list(r.presets, MAX.presets, (v) => {
      const p = obj(v);
      const id = idOf(p.id);
      return id ? { id, name: str(p.name, 40) || id, widgets: list(p.widgets, MAX.presetWidgets, readWidget) } : null;
    }),
    protect: {
      on: protect.on === true,
      landscape: readRect(protect.landscape, DEFAULT_PROTECT.landscape),
      portrait: readRect(protect.portrait, DEFAULT_PROTECT.portrait),
    },
  };
}

export const defaultSetup = (): SceneSetup => ({ title: '', subtitle: '', names: [], minutes: 5, move: 'fade' });

// ─── Travelling inside the overlay ───────────────────────────────────────────

const round = (_: string, v: unknown) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 10_000) / 10_000 : v);

/** Plain ASCII, so cutting it into pieces can never split a character. */
const encode = (fx: StudioFx) => JSON.stringify(fx, round).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

function isBlank(fx: StudioFx): boolean {
  return JSON.stringify(fx) === JSON.stringify(emptyFx());
}

/** The widget list as it is saved: the creator's widgets, then the carrier when there is something in it. */
export function packFx(widgets: readonly OverlayWidget[], fx: StudioFx): OverlayWidget[] {
  const rest = widgets.filter((w) => w.kind !== FX_KIND);
  const clean = readFx(fx);
  if (isBlank(clean)) return rest;
  const data = encode(clean);
  const settings: Record<string, unknown> = { v: FX_VERSION, n: Math.ceil(data.length / CHUNK), sum: hash(data) };
  for (let i = 0; i * CHUNK < data.length; i++) settings[`d${i}`] = data.slice(i * CHUNK, (i + 1) * CHUNK);
  const rect = { x: 0, y: 0, w: 1, h: 1 };
  return [...rest, { id: `${FX_KIND}-1`, kind: FX_KIND, enabled: true, z: 0, landscape: rect, portrait: { ...rect }, settings }];
}

/** False when a saved list would be longer than the overlay may be. */
export const fxFits = (fx: StudioFx) => encode(readFx(fx)).length <= CHUNK * MAX_CHUNKS;

export type FxState = 'none' | 'ok' | 'newer' | 'damaged';

/** Read the extras back out of a saved list, and say what state they were in. */
export function unpackFx(widgets: readonly OverlayWidget[] | undefined): { fx: StudioFx; state: FxState } {
  const carrier = widgets?.find((w) => w.kind === FX_KIND);
  if (!carrier) return { fx: emptyFx(), state: 'none' };
  const s = obj(carrier.settings);
  if (typeof s.v === 'number' && s.v > FX_VERSION) return { fx: emptyFx(), state: 'newer' };
  const n = num(s.n, 0, MAX_CHUNKS, 0);
  let data = '';
  for (let i = 0; i < n; i++) data += typeof s[`d${i}`] === 'string' ? s[`d${i}`] : '';
  if (!data || hash(data) !== s.sum) return { fx: emptyFx(), state: 'damaged' };
  try {
    return { fx: readFx(JSON.parse(data)), state: 'ok' };
  } catch {
    return { fx: emptyFx(), state: 'damaged' };
  }
}

/**
 * Whether what came back from a save still holds the looks and extras that
 * were sent. The studio tells the creator when it does not, instead of saying
 * "Saved" over something the server left out.
 */
export function survived(sent: readonly OverlayWidget[], back: readonly OverlayWidget[]): boolean {
  const byId = new Map(back.map((w) => [w.id, w]));
  return sent.every((w) => {
    const got = byId.get(w.id);
    if (w.kind === FX_KIND) return !!got && obj(got.settings).sum === w.settings.sum && unpackFx(back).state === 'ok';
    const keys = Object.keys(w.settings ?? {}).filter((k) => k.startsWith('fx'));
    return keys.every((k) => obj(got?.settings)[k] === w.settings[k]);
  });
}

// ─── Sharing a pack as a file ────────────────────────────────────────────────

export function exportPack(pack: CreatorPack): string {
  return JSON.stringify({ format: 'riftn-overlay-pack', v: FX_VERSION, name: pack.name, base: pack.base, look: readLook(pack.look) }, null, 2);
}

/** A pack from a file someone picked, or why it cannot be used. */
export function importPack(text: string, id: string): CreatorPack | 'size' | 'format' | 'newer' {
  if (text.length > 20_000) return 'size';
  let raw: Record<string, unknown>;
  try {
    raw = obj(JSON.parse(text));
  } catch {
    return 'format';
  }
  if (raw.format !== 'riftn-overlay-pack') return 'format';
  if (typeof raw.v !== 'number' || raw.v > FX_VERSION) return 'newer';
  return readCreatorPack({ ...raw, id }) ?? 'format';
}

/**
 * The parts that are switched while live: the scene that is up, the effect
 * just fired, the game being played. Saving a layout keeps whatever the
 * stream has now rather than putting back what it had when editing began.
 */
export const withLive = (fx: StudioFx, live: StudioFx): StudioFx => ({
  ...fx,
  scenes: { ...fx.scenes, active: live.scenes.active, since: live.scenes.since },
  effects: { ...fx.effects, fire: live.effects.fire },
  game: live.game,
});
