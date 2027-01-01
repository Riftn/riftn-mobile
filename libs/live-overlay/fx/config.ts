/**
 * What a creator saved about packs, motion, entrances, sequences, effects,
 * scenes and games: its shape, its limits, and how it travels.
 *
 * It rides inside the overlay the stream API already stores, two ways:
 *
 *   - a widget's look sits in that widget's own `settings`, as plain values
 *     beside the ones it always had. A client that predates packs ignores them
 *     and draws the widget as it always did.
 *   - everything about the whole overlay sits in extra widgets of kind
 *     `studio_fx`, as many as it takes to stay under what one widget may hold.
 *     Clients skip kinds they do not know, so an older one shows the creator's
 *     ordinary layout.
 *
 * Nothing read here is trusted. Every value is clamped or dropped, a newer
 * version than this client knows is left alone rather than half-understood,
 * and text cut short on the way is caught by its checksum.
 */
import type { OverlayRect, OverlayWidget } from '../types';
import { FX_KIND } from './kinds';
import { EASES, MOVES, PARTICLES, type EaseId, type MoveId, type ParticleId } from './motion';
import { PACKS, isPack, type PackId, type Skin } from './packs';
import { FONT_IDS, clamp, contrast, hash, mix, sheetFacts, type FaceId, type FontId } from './pen';

export { FX_KIND };
/** Raise this when something is added that an older client would drop by saving. */
export const FX_VERSION = 2;
/** The form a pack file is in. */
const PACK_FILE_VERSION = 1;
/** What the overlay service takes: bytes of one widget's settings, bytes of them all, and how many. */
export const LIMIT = { widget: 8192, overlay: 128 * 1024, widgets: 40 } as const;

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
  /** The shared look this one was added from, and which version of it. */
  from?: { id: string; v: number };
}

/** A typeface the creator uploaded. */
export interface OwnFont {
  id: string;
  name: string;
  url: string;
}
/** How a look names one of them. */
export type OwnFontRef = `own:${string}`;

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
  font?: FontId | OwnFontRef;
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
  /** The same picture's frames side by side, for screens that cannot play the original. */
  sheet?: string;
}

const OWN_FONT = /^own:[0-9a-f]{24}$/;
export const isOwnFont = (v: unknown): v is OwnFontRef => typeof v === 'string' && OWN_FONT.test(v);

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
  put('font', FONT_IDS.includes(v.font as FontId) || isOwnFont(v.font) ? (v.font as Look['font']) : undefined);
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
  put('sheet', out.image && typeof v.sheet === 'string' && isSheet(v.sheet) ? v.sheet : undefined);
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

/** Fonts and frame sheets are made by the overlay service itself, and only ever live in its own folder. */
const OVERLAY_FILE = /^https:\/\/(media\.riftn\.com|dehubcdn\.ams3\.cdn\.digitaloceanspaces\.com)\/overlay-files\/[0-9a-f]{32}/;
export const isOverlayFont = (url: string) => OVERLAY_FILE.test(url) && /\/[0-9a-f]{32}\.(ttf|otf)$/.test(url);
export const isSheet = (url: string) => OVERLAY_FILE.test(url) && /\/[0-9a-f]{32}-[\dx-]+\.webp$/.test(url) && !!sheetFacts(url);

export const isMovingMedia = (url: string) => /\.webm$/i.test(url);

/** The names a look goes by inside a widget's settings. */
const LOOK_KEYS: Array<[keyof Look, string]> = [
  ['enter', 'fxEnter'], ['exit', 'fxExit'], ['ease', 'fxEase'], ['enterMs', 'fxEnterMs'], ['exitMs', 'fxExitMs'], ['holdMs', 'fxHoldMs'],
  ['particles', 'fxParticles'], ['density', 'fxDensity'], ['font', 'fxFont'], ['accent', 'fxAccent'], ['plate', 'fxPlate'], ['opacity', 'fxOpacity'],
  ['scale', 'fxScale'], ['shiftX', 'fxShiftX'], ['shiftY', 'fxShiftY'], ['power', 'fxPower'], ['sound', 'fxSound'], ['volume', 'fxVolume'], ['image', 'fxImage'], ['sheet', 'fxSheet'],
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
export interface Style extends Required<Omit<Look, 'sound' | 'image' | 'sheet' | 'font' | 'accent' | 'holdMs'>> {
  skin: Skin;
  holdMs?: number;
  sound?: string;
  image?: string;
  sheet?: string;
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
  if (isOwnFont(look.font)) s = { ...s, display: `${look.font}/${baseFace(skin.display)}` };
  else if (look.font && look.font !== skin.display) s = { ...s, display: look.font, size: FONT_SIZE[look.font] };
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
    sheet: look.sheet,
  };
}

/** The built-in typeface in a face: itself, or the one standing in for a creator's. */
export const baseFace = (face: FaceId): FontId => face.slice(face.indexOf('/') + 1) as FontId;
/** The id of the creator's typeface in a face, if it is one. */
export const ownFace = (face: FaceId): string | null => (face.startsWith('own:') ? face.slice(4, face.indexOf('/')) : null);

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
  /** Loyalty points a viewer needs for a level entrance: one of LEVEL_STEPS. */
  minPoints: number;
  cooldownMin: number;
  /** Arrivals this close together share one entrance. */
  groupSec: number;
  pack: PackId;
}

/** Points in steps. The room is told which step somebody is on, never their points. */
export const LEVEL_STEPS = [100, 250, 500, 1000, 2500, 5000, 10_000, 25_000, 50_000, 100_000] as const;
/** The step nearest what was asked for, never an easier one. */
export const levelStep = (points: number): number => LEVEL_STEPS.find((step) => step >= points) ?? LEVEL_STEPS[LEVEL_STEPS.length - 1];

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
  /** Typefaces of the creator's own that looks in this overlay may use. */
  fonts: OwnFont[];
  /** The part of the picture effects stay off: a face, a scoreboard. */
  protect: Protect;
}

export const MAX = { packs: 8, triggers: 10, sequences: 10, steps: 8, vips: 50, presets: 4, names: 4, presetWidgets: 20, fonts: 6 } as const;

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
  const from = obj(p.from);
  const shared = idOf(from.id);
  return {
    id,
    name: str(p.name, 40).trim() || PACKS[p.base].id,
    base: p.base,
    look: readLook(p.look),
    ...(shared && { from: { id: shared, v: Math.round(num(from.v, 1, 1e6, 1)) } }),
  };
}

export function readOwnFont(raw: unknown): OwnFont | null {
  const f = obj(raw);
  if (!isOwnFont(`own:${f.id}`) || typeof f.url !== 'string' || !isOverlayFont(f.url)) return null;
  return { id: f.id as string, name: str(f.name, 40).trim() || 'Font', url: f.url };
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
    if (/^\w{1,40}$/.test(k) && k !== '__proto__' && (typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && v.length <= 2000))) settings[k] = v;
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
    fonts: list(r.fonts, MAX.fonts, readOwnFont),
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

/** How many bytes text takes up on its way to the server and in it. */
export function byteLength(text: string): number {
  let n = text.length;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) continue;
    // A pair is two of these, and four bytes together. Half a pair is written out as \udXXX, but never gets this far.
    n += c < 0x800 || (c >= 0xd800 && c < 0xe000) ? 1 : 2;
  }
  return n;
}
const sizeOf = (value: unknown) => byteLength(JSON.stringify(value));

/**
 * The text is JSON inside JSON, where every quote would cost a second byte.
 * Swapping the two kinds of quote keeps it short, and swapping again undoes it.
 */
const swap = (text: string) => text.replace(/["']/g, (q) => (q === '"' ? "'" : '"'));
/** Half a character on its own cannot be stored: it would come back as something else. */
const whole = (text: string) => text.replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, (c) => (c.length === 2 ? c : '\ufffd'));
const encode = (value: unknown) => swap(whole(JSON.stringify(value, round)));

/** Longest single piece of text in a carrier. */
const PIECE = 400;
const PLAIN = /^[ !#-[\]-~]$/;
const KEPT = 'kept';
const SHOW = 'show';
type Group = typeof KEPT | typeof SHOW;
const FULL_RECT: OverlayRect = { x: 0, y: 0, w: 1, h: 1 };

/** Share text out over as many carriers as it takes, each measured exactly as the server measures it. */
function carry(data: string, group: Group, first: number): OverlayWidget[] {
  const sum = hash(data);
  // Room for the two counts that are only known at the end.
  const head = (part: number, parts: number, n: number) => ({ v: FX_VERSION, g: group, sum, part, parts, n });
  const room = LIMIT.widget - sizeOf(head(99, 99, 999));
  const loads: string[][] = [[]];
  let used = 0;
  let piece = '';
  let pieceBytes = 0;
  const close = () => {
    if (piece) loads[loads.length - 1].push(piece);
    piece = '';
    pieceBytes = 0;
  };
  for (const ch of data) {
    const bytes = PLAIN.test(ch) ? 1 : sizeOf(ch) - 2;
    // `,"d123":""` around every piece.
    if (piece.length + ch.length > PIECE) {
      used += pieceBytes + 10;
      close();
    }
    if (used + pieceBytes + bytes + 10 > room) {
      close();
      loads.push([]);
      used = 0;
    }
    piece += ch;
    pieceBytes += bytes;
  }
  close();
  return loads.map((pieces, i) => ({
    id: `${FX_KIND}-${first + i}`,
    kind: FX_KIND,
    // Viewers are only sent widgets that are switched on, so what the studio keeps for itself never reaches them.
    enabled: group === SHOW,
    z: 0,
    landscape: { ...FULL_RECT },
    portrait: { ...FULL_RECT },
    settings: { ...head(i, loads.length, pieces.length), ...Object.fromEntries(pieces.map((d, j) => [`d${j}`, d])) },
  }));
}

const isBlank = (value: unknown, blank: unknown) => JSON.stringify(value) === JSON.stringify(blank);

/** The widget list as it is saved: the creator's widgets, then the carriers when there is something in them. */
export function packFx(widgets: readonly OverlayWidget[], fx: StudioFx): OverlayWidget[] {
  const { presets, ...show } = readFx(fx);
  const { presets: none, ...blank } = emptyFx();
  const out = widgets.filter((w) => w.kind !== FX_KIND);
  const carriers: OverlayWidget[] = [];
  if (!isBlank(show, blank)) carriers.push(...carry(encode(show), SHOW, 1));
  if (!isBlank(presets, none)) carriers.push(...carry(encode({ presets }), KEPT, carriers.length + 1));
  return [...out, ...carriers];
}

/** Which part of the extras takes the most room, named as the studio names it. */
export type Heavy = 'presets' | 'sequences' | 'packs' | 'scenes' | 'arrivals' | 'widgets';
export type SaveProblem =
  /** More widgets than an overlay can hold. `extras` of them are taken by what rides along. */
  | { why: 'widgets'; over: number; extras: number; heavy: Heavy }
  /** One widget has too much written in it. */
  | { why: 'widget'; id: string; kind: string }
  /** All of it together is too big. `share` is by how much, as a part of what fits. */
  | { why: 'total'; share: number; heavy: Heavy };

/**
 * Whether a layout can be saved, worked out before anything is sent: the
 * server takes all of it or none, and its answer does not say what to remove.
 */
export function checkSave(sending: readonly OverlayWidget[], fx: StudioFx): SaveProblem | null {
  const own = sending.filter((w) => w.kind !== FX_KIND);
  const big = own.find((w) => sizeOf(w.settings ?? {}) > LIMIT.widget);
  if (big) return { why: 'widget', id: big.id, kind: big.kind };
  const total = sizeOf(sending);
  const parts: Array<[Heavy, number]> = [
    ['widgets', sizeOf(own)], ['presets', sizeOf(fx.presets)], ['sequences', sizeOf(fx.sequences)], ['packs', sizeOf(fx.packs)], ['scenes', sizeOf(fx.scenes.setups)], ['arrivals', sizeOf(fx.arrivals.vips)],
  ];
  const heaviest = (all: typeof parts) => all.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  if (total > LIMIT.overlay) return { why: 'total', share: total / LIMIT.overlay - 1, heavy: heaviest(parts) };
  if (sending.length > LIMIT.widgets) return { why: 'widgets', over: sending.length - LIMIT.widgets, extras: sending.length - own.length, heavy: heaviest(parts.slice(1)) };
  return null;
}

/**
 * The extras with a typeface added, making room by letting go of ones nothing
 * wears any more. Null when every place is taken by one in use.
 */
export function withFont(fx: StudioFx, widgets: readonly OverlayWidget[], font: OwnFont): StudioFx | null {
  const others = fx.fonts.filter((f) => f.id !== font.id);
  if (others.length < MAX.fonts) return { ...fx, fonts: [...others, readOwnFont(font) ?? font] };
  const text = JSON.stringify([widgets, fx.packs, fx.presets]);
  const worn = others.filter((f) => text.includes(`own:${f.id}`));
  return worn.length < MAX.fonts ? { ...fx, fonts: [...worn, readOwnFont(font) ?? font] } : null;
}

/** How many widgets of their own a creator can have beside these extras. */
export const widgetRoom = (fx: StudioFx) => LIMIT.widgets - packFx([], fx).length;

export type FxState = 'none' | 'ok' | 'newer' | 'damaged';

/** One group's text, whole and unchanged. Null when a part is missing or was altered. */
function collect(carriers: OverlayWidget[]): string | null {
  const parts = carriers.map((w) => obj(w.settings)).sort((a, b) => num(a.part, 0, 99, 0) - num(b.part, 0, 99, 0));
  const count = num(parts[0].parts, 1, LIMIT.widgets, 1);
  if (parts.length !== count || parts.some((s, i) => num(s.part, 0, 99, 0) !== i || s.sum !== parts[0].sum)) return null;
  let data = '';
  for (const s of parts) for (let i = 0; i < num(s.n, 0, 999, 0); i++) data += typeof s[`d${i}`] === 'string' ? s[`d${i}`] : '';
  return data && hash(data) === parts[0].sum ? data : null;
}

/** Read the extras back out of a saved list, and say what state they were in. */
export function unpackFx(widgets: readonly OverlayWidget[] | undefined): { fx: StudioFx; state: FxState } {
  const carriers = (widgets ?? []).filter((w) => w.kind === FX_KIND);
  if (!carriers.length) return { fx: emptyFx(), state: 'none' };
  const version = (w: OverlayWidget) => num(obj(w.settings).v, 0, 1e6, 0);
  if (carriers.some((w) => version(w) > FX_VERSION)) return { fx: emptyFx(), state: 'newer' };
  const raw: Record<string, unknown> = {};
  try {
    const first = carriers.filter((w) => version(w) < 2);
    if (first.length) {
      // The first form: one carrier, plain JSON.
      const data = collect([first[0]]);
      if (data === null) return { fx: emptyFx(), state: 'damaged' };
      Object.assign(raw, obj(JSON.parse(data)));
    } else {
      for (const group of [SHOW, KEPT]) {
        const mine = carriers.filter((w) => obj(w.settings).g === group);
        if (!mine.length) continue;
        const data = collect(mine);
        if (data === null) return { fx: emptyFx(), state: 'damaged' };
        Object.assign(raw, obj(JSON.parse(swap(data))));
      }
    }
    return { fx: readFx(raw), state: 'ok' };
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
    if (!got || got.kind !== w.kind) return false;
    const keys = Object.keys(w.settings ?? {}).filter((k) => w.kind === FX_KIND || k.startsWith('fx'));
    return keys.every((k) => obj(got.settings)[k] === w.settings[k]);
  });
}

// ─── Sharing a pack as a file ────────────────────────────────────────────────

/** A look as it travels in a file: a typeface of the creator's own stays behind, since a file cannot carry its licence. */
function portable(look: Look): Look {
  const out = readLook(look);
  if (isOwnFont(out.font)) delete out.font;
  return out;
}

export function exportPack(pack: CreatorPack): string {
  return JSON.stringify({ format: 'riftn-overlay-pack', v: PACK_FILE_VERSION, name: pack.name, base: pack.base, look: portable(pack.look) }, null, 2);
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
  if (typeof raw.v !== 'number' || raw.v > PACK_FILE_VERSION) return 'newer';
  return readCreatorPack({ ...raw, from: undefined, id }) ?? 'format';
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
