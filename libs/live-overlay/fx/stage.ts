/**
 * The overlay with a look on it: what is on screen, what has happened to it,
 * and how to draw it now.
 *
 * One stage serves every place an overlay is drawn. The player, the OBS page
 * and Live Studio each give it the same events and ask it to paint; the
 * broadcast painter does the same onto the outgoing video. It knows nothing
 * about any of them, never talks to the network, and never sends anything.
 *
 * It draws only what a creator dressed. Widgets without a pack are left to the
 * client, which draws them the way it always has.
 */
import { WHEEL_HOLD_MS, isAlert } from './kinds';
import { applyPose, paintNotice } from './alerts';
import { ArrivalDesk, levelFloor, type Shown } from './arrivals';
import { FX_KIND, baseFace, emptyFx, ownFace, resolve, styleOf, unpackFx, type EffectId, type Moment, type OwnFont, type SceneId, type Sequence, type StudioFx, type Style, type Tier } from './config';
import { BRIGHT, EFFECT_MS, jolt, paintEffect } from './effects';
import { MAX_FACES, NoticeQueue, userKey, type FiredRule, type Notice, type RoomEvent, type RoomUser } from './feed';
import { gameLayout, gameOf, isOver, paintGame, paintKing, type PollLike } from './games';
import { Kit, type Host } from './kit';
import { Glide } from './motion';
import { PACKS } from './packs';
import { clamp, clamp01, hash, type Box, type FontId, type Pen } from './pen';
import { SCENE_MOVE_MS, paintScene, revealScene, sceneHides } from './scenes';
import { Sequencer, matches, type Happening } from './sequences';
import * as W from './widgets';
import type { OverlayRect, OverlayWidget } from '../types';

export interface StageOverlay {
  widgets: OverlayWidget[];
  stats?: { totalTips: number; followers: number; startedAt?: string | null; reactions?: number } | null;
  controls?: { alertsPaused?: boolean; soundsMuted?: boolean } | null;
}

export interface Train {
  level: number;
  completed: number;
  into: number;
  need: number;
  startedAt: string;
  expiresAt: string;
  ended?: boolean;
}

export interface StageOptions {
  /** Monotonic, on the same timeline as the `now` painting is given. */
  clock?: () => number;
  /** Epoch ms, for anything counted against a server's time. */
  wall?: () => number;
  /** A recording: what the creator has switched on right now was not on back then. */
  replay?: boolean;
}

type S = Record<string, unknown>;
const text = (s: S, k: string, d = '') => (typeof s[k] === 'string' ? (s[k] as string) : d);
const num = (s: S, k: string, d: number) => (typeof s[k] === 'number' && Number.isFinite(s[k]) ? (s[k] as number) : d);
const flag = (s: S, k: string, d: boolean) => (typeof s[k] === 'boolean' ? (s[k] as boolean) : d);

const ALERT_OF: Record<string, Notice['moment']> = {
  tip_alert: 'tip',
  follow_alert: 'follow',
  subscribe_alert: 'subscribe',
  share_alert: 'share',
  join_alert: 'join',
  rule_alert: 'rule',
};

const SPIN_MS = 5000;
const CONFIRM_WAIT_MS = 120_000;
const CHAT_LIFE_MS = 45_000;
/** How long a finished poll stays up. A game stays long enough to see how it ended. */
export const POLL_HOLD_MS = 10_000;
const GAME_HOLD_MS = 16_000;
const ANSWER_WAIT_MS = 30 * 60_000;
/** How long the final count is waited for once a poll's time is up. */
const FINAL_WAIT_MS = 2500;

interface Row {
  key: string;
  user: RoomUser;
  value: number;
}

/** What one widget remembers. Only the parts its kind uses are ever filled. */
interface State {
  kind: string;
  queue?: NoticeQueue;
  held: Map<string, { n: Notice; at: number }>;
  seen: Set<string>;
  value?: Glide;
  reachedAt: number;
  hearts: Array<{ at: number; seed: number }>;
  drops: Array<{ at: number; seed: number }>;
  places: Map<string, { glide: Glide; rank: number; rose: number }>;
  wheels: Array<{ segments: string[]; result: number; user: RoomUser }>;
  wheel: { segments: string[]; result: number; user: RoomUser; at: number } | null;
  shownAt: number;
}

interface Active {
  id: EffectId;
  seed: number;
  at: number;
  target: Box | null;
  widget: string;
}

/** Somewhere to tap, in the same units as the box it was asked for. */
export interface Hit {
  box: Box;
  vote?: number;
  user?: RoomUser;
}

const MAX_EFFECTS = 2;
/** How long a plain join waits to hear whether it is an entrance. */
const KNOWN_WAIT_MS = 2200;
const MAX_KNOWN = 2000;
const BRIGHT_GAP_MS = 1300;

export class Stage {
  private kit: Kit;
  private clock: () => number;
  private wall: () => number;
  private replay: boolean;
  private overlay: StageOverlay | null = null;
  private fx: StudioFx = emptyFx();
  private states = new Map<string, State>();
  private styles = new Map<string, Style>();
  private tips = 0;
  private follows = 0;
  private hearts = 0;
  private baseKey = '';
  private viewers = new Glide(0, 900);
  private poll: PollLike | null = null;
  private mine: number | null = null;
  private pollGlides: Glide[] = [];
  private pollTotal = new Glide(0);
  private hitAt = -1e9;
  private gamePoll: PollLike | null = null;
  /** When the final count of the poll was in, by this screen's own clock. 0 until it is. */
  private finalAt = 0;
  private answeredAt = 0;
  private subathon: { running: boolean; endsAt: string | null; lastAdd: { seconds: number; at: number } | null } | null = null;
  private train: Train | null = null;
  private trainUpAt = -1e9;
  private supporters: Row[] = [];
  private points: Row[] = [];
  private level: { level: number; progressToNext: number; currentStreakWeeks: number } | null = null;
  private feed: Array<{ key: string; user: RoomUser; text: string; at: number }> = [];
  private chat: Array<{ key: string; user: RoomUser; text: string; at: number }> = [];
  private feedSeq = 0;
  private people: RoomUser[] = [];
  private tippers = new Map<string, RoomUser>();
  private streaks = new Map<string, number>();
  private subscribers = new Set<string>();
  private gifters = new Set<string>();
  private levels = new Map<string, number>();
  private desk = new ArrivalDesk();
  private arrivals = new NoticeQueue();
  private titles = new NoticeQueue();
  private titleSeq = 0;
  private steps: Sequencer;
  private effects: Active[] = [];
  private wanted: Active[] = [];
  private brightAt = -1e9;
  private heard: string[] = [];
  private paid: string[] = [];
  private fired: string | null | undefined;
  private scene: { id: SceneId | null; before: SceneId | null; at: number } | null = null;
  private crownedAt = -1e9;
  private kingKey: string | null = null;
  private later: Array<{ at: number; run: () => void }> = [];
  private tickedAt = -1;
  /** The viewer's own switch for effects over the picture. */
  effectsOn = true;
  /** One widget shown by itself: a scene it is not part of cannot cover it. */
  alone = false;

  constructor(host: Host, options: StageOptions = {}) {
    this.kit = new Kit(host);
    this.clock = options.clock ?? (() => performance.now());
    this.wall = options.wall ?? Date.now;
    this.replay = options.replay ?? false;
    this.steps = new Sequencer((step) => {
      if (step.kind === 'effect') this.effect(step.value as EffectId, `step-${(this.titleSeq += 1)}`);
      else if (step.kind === 'spotlight') this.effect('spotlight', `step-${(this.titleSeq += 1)}`, step.value);
      else if (step.kind === 'sound') this.sound(step.value, 0.7);
      else this.titles.push({ key: `title-${(this.titleSeq += 1)}`, moment: 'rule', users: [], count: 1, text: step.value, holdMs: 4200 });
    });
  }

  // ─── What is on it ─────────────────────────────────────────────────────────

  setOverlay(overlay: StageOverlay | null) {
    const now = this.clock();
    const first = this.fired === undefined;
    this.overlay = overlay;
    this.fx = unpackFx(overlay?.widgets).fx;
    if (this.replay) {
      this.fx.scenes.active = null;
      this.fx.game = null;
      this.fx.effects.fire = null;
    }
    const stats = overlay?.stats;
    const key = `${stats?.totalTips ?? 0}|${stats?.followers ?? 0}|${stats?.reactions ?? 0}`;
    if (key !== this.baseKey) {
      // Fresh figures already include everything counted here.
      this.baseKey = key;
      this.tips = this.follows = this.hearts = 0;
    }
    const alive = new Set<string>([POLL_ID, KING_ID]);
    this.styles.clear();
    for (const w of overlay?.widgets ?? []) {
      const style = this.styleFor(w);
      if (!style) continue;
      this.styles.set(w.id, style);
      alive.add(w.id);
      const kept = this.states.get(w.id);
      if (!kept || kept.kind !== w.kind) this.states.set(w.id, this.fresh(w.id, w.kind));
    }
    for (const id of this.states.keys()) if (!alive.has(id)) this.states.delete(id);

    this.steps.set(this.fx.sequences);
    const paused = !!overlay?.controls?.alertsPaused;
    this.steps.pause(paused);
    if (paused) {
      this.desk.clear();
      this.arrivals.clear();
      this.wanted = [];
      this.later = [];
    }
    const fire = this.fx.effects.fire;
    if (overlay) {
      // The one saved before this page opened has already been seen.
      if (this.fired !== undefined && fire && fire.id !== this.fired && Math.abs(this.wall() - fire.at) < 20_000) this.effect(fire.effect, fire.id);
      this.fired = fire?.id ?? null;
    }
    const next = this.fx.scenes.active;
    if (!this.scene) this.scene = { id: next, before: null, at: -1e9 };
    else if (this.scene.id !== next) this.scene = { id: next, before: this.scene.id, at: now };
    const answer = this.fx.game?.answer ?? -1;
    if (answer < 0) this.answeredAt = 0;
    // An answer that was there before this page opened is old news.
    else if (!this.answeredAt) this.answeredAt = first ? 1 : this.wall();
    if (gameOf(this.fx.game, this.poll)) this.gamePoll = this.poll;
  }

  private styleFor(w: OverlayWidget): Style | null {
    if (w.kind === FX_KIND) return null;
    // A gift's own animation belongs to the player. Only its banner can be dressed.
    if (w.kind === 'tip_alert' && w.settings?.style !== 'banner') return null;
    const style = styleOf(w.settings, this.fx.packs);
    if (style) return style;
    return w.kind === 'media' ? resolve(PACKS.minimal, {}) : null;
  }

  private fresh(id: string, kind: string): State {
    const st: State = { kind, held: new Map(), seen: new Set(), reachedAt: -1e9, hearts: [], drops: [], places: new Map(), wheels: [], wheel: null, shownAt: this.clock() };
    if (ALERT_OF[kind]) {
      st.queue = new NoticeQueue();
      st.queue.onShow = () => {
        const s = this.styles.get(id);
        if (s?.sound) this.sound(s.sound, s.volume);
      };
    }
    return st;
  }

  private state(id: string, kind: string): State {
    let st = this.states.get(id);
    if (!st) this.states.set(id, (st = this.fresh(id, kind)));
    return st;
  }

  get config(): StudioFx {
    return this.fx;
  }

  /** The typefaces what is on it needs. */
  get fonts(): Set<FontId> {
    const out = new Set<FontId>([...this.styles.values()].map((s) => baseFace(s.skin.display)));
    if (this.fx.scenes.active || this.fx.game || this.fx.sequences.length) out.add(baseFace(PACKS[this.fx.scenes.pack].display));
    if (this.fx.arrivals.on) out.add(baseFace(PACKS[this.fx.arrivals.pack].display));
    return out;
  }

  /** The creator's own typefaces that something on it is written in. */
  get ownFonts(): OwnFont[] {
    const used = new Set([...this.styles.values()].map((s) => ownFace(s.skin.display)));
    return this.fx.fonts.filter((f) => used.has(f.id));
  }

  get activeScene(): SceneId | null {
    return this.scene?.id ?? null;
  }

  /** Whether the stage draws this widget. False: the client draws it as it always has. */
  draws(w: OverlayWidget): boolean {
    if (this.styles.has(w.id)) return true;
    if (w.kind === 'poll') return !!this.game();
    if (w.kind === 'points_board') return this.fx.game?.id === 'king';
    return false;
  }

  /** Whether a widget has no place in the scene that is up, whoever draws it. */
  hidden(w: { kind: string }): boolean {
    return w.kind === FX_KIND || (!this.alone && sceneHides(this.activeScene, w.kind));
  }

  /** King of the Stream is on, and the creator has not placed a board for it. */
  get needsKing(): boolean {
    return this.fx.game?.id === 'king' && !this.overlay?.widgets.some((w) => w.enabled && w.kind === 'points_board');
  }

  /** What the stage would like fed, beyond the room's events. */
  get wants(): { chat: boolean; points: boolean; supporters: boolean; train: boolean } {
    const kinds = new Set((this.overlay?.widgets ?? []).filter((w) => w.enabled).map((w) => w.kind));
    const on = (m: Moment) => this.fx.effects.triggers.some((t) => t.on === m) || this.fx.sequences.some((s) => s.enabled && s.on === m);
    return {
      chat: kinds.has('chat_box') || this.activeScene === 'chat',
      points: kinds.has('points_board') || this.fx.game?.id === 'king' || (this.fx.arrivals.on && this.fx.arrivals.tiers.level),
      supporters: kinds.has('top_supporters') || this.activeScene === 'ending' || (this.fx.arrivals.on && this.fx.arrivals.tiers.supporter),
      train: kinds.has('hype_train') || on('hype'),
    };
  }

  // ─── What happens to it ────────────────────────────────────────────────────

  publish(raw: unknown) {
    if (!raw || typeof raw !== 'object') return;
    const e = raw as RoomEvent;
    if (typeof e.type !== 'string') return;
    const now = this.clock();
    const user = e.user ?? {};
    const who = userKey(user);
    switch (e.type) {
      case 'viewers':
        if (Number.isFinite(e.count)) this.viewers.set(e.count!, now);
        return;
      case 'chat':
        if (!e.id || !e.text || this.chat.some((c) => c.key === e.id)) return;
        this.chat.push({ key: e.id, user, text: e.text, at: now });
        if (this.chat.length > 24) this.chat.shift();
        return;
      case 'chatDeleted':
        this.chat = this.chat.filter((c) => c.key !== e.id);
        return;
      case 'reaction': {
        const n = clamp(Math.floor(e.taps ?? 1), 1, 1000);
        this.hearts += n;
        for (const [id, st] of this.states) {
          if (st.kind !== 'reaction_counter') continue;
          st.value?.set(this.base('reactions'), now);
          for (let i = 0; i < Math.min(n, 4) && st.hearts.length < 14; i++) st.hearts.push({ at: now + i * 90, seed: hash(`${id}${now}${i}`) % 9999 });
        }
        return;
      }
      case 'tip':
        if (e.transactionHash) this.remember(e.transactionHash, user);
        this.alert('tip', e, now);
        return;
      case 'tipConfirmed': {
        const paid = Number(e.paidAmount) || 0;
        if (paid <= 0) return;
        // A socket that reconnects can be told of the same payment again.
        if (e.transactionHash) {
          if (this.paid.includes(e.transactionHash)) return;
          this.paid.push(e.transactionHash);
          if (this.paid.length > 200) this.paid.shift();
        }
        const from = e.user ?? this.tippers.get(e.transactionHash ?? '') ?? {};
        const key = userKey(from);
        if (key) this.gifters.add(key);
        this.counted('tips', paid, now);
        for (const [id, st] of this.states) {
          if (st.kind !== 'tip_jar') continue;
          st.drops.push({ at: now, seed: hash(`${id}${now}`) % 9999 });
          if (st.drops.length > 5) st.drops.shift();
        }
        this.line(from, this.kit.t('liveOverlay.fx.did.tip', { amount: this.kit.money(Math.floor(paid)), tokens: this.kit.tokens() }), now);
        this.alert('tipConfirmed', e, now);
        this.happen({ key: `tip:${e.transactionHash || `${key}:${now}`}`, on: 'tip', value: paid });
        return;
      }
      case 'follow':
        this.counted('followers', 1, now);
        this.line(user, this.kit.t('liveOverlay.fx.did.follow'), now);
        this.alert('follow', e, now);
        this.happen({ key: `follow:${who || now}`, on: 'follow', value: 1 });
        return;
      case 'share': {
        const streak = (this.streaks.get(who) ?? 0) + 1;
        this.streaks.set(who, streak);
        this.line(user, this.kit.t('liveOverlay.fx.did.share'), now);
        this.alert('share', { ...e, count: streak }, now);
        this.happen({ key: `share:${who}:${streak}`, on: 'share', value: streak });
        return;
      }
      case 'subscribe':
        if (who) this.subscribers.add(who);
        this.line(user, this.kit.t('liveOverlay.fx.did.subscribe'), now);
        this.alert('subscribe', e, now);
        this.happen({ key: `subscribe:${who || now}`, on: 'subscribe', value: 1 });
        return;
      case 'giftSub':
        for (const r of e.recipients ?? []) if (userKey(r)) this.subscribers.add(userKey(r));
        this.line(user, this.kit.t('liveOverlay.fx.did.giftSub', { count: e.count ?? 1, n: this.kit.count(e.count ?? 1) }), now);
        this.alert('giftSub', e, now);
        this.happen({ key: `giftSub:${who}:${now}`, on: 'giftSub', value: e.count ?? 1 });
        return;
      case 'join': {
        if (!who) return;
        if (!this.people.some((u) => userKey(u) === who)) {
          this.people.push(user);
          if (this.people.length > 12) this.people.shift();
        }
        if (this.paused) return;
        if (this.desk.join(user, this.fx.arrivals, this.known(), now)) return;
        // The server's word on who they are follows a moment later: an entrance then stands in for the plain alert.
        if (this.fx.arrivals.on) this.later.push({ at: now + KNOWN_WAIT_MS, run: () => void (this.desk.has(user, this.clock()) || this.alert('join', e, this.clock())) });
        else this.alert('join', e, now);
        return;
      }
      case 'arrivals': {
        let named = 0;
        for (const raw of Array.isArray(e.people) ? e.people.slice(0, 40) : []) {
          const shown = (raw ?? {}) as Shown;
          const key = userKey(shown.user);
          if (!key) continue;
          if (shown.subscriber) this.subscribers.add(key);
          if (shown.supporter) this.gifters.add(key);
          const floor = levelFloor(shown.level);
          if (floor) this.levels.set(key, floor);
          if (!this.paused && this.desk.join(shown.user!, this.fx.arrivals, this.known(), now)) named += 1;
        }
        if (named) this.desk.more(Number(e.more) || 0);
        for (const kept of [this.subscribers, this.gifters, this.levels]) while (kept.size > MAX_KNOWN) kept.delete(kept.keys().next().value as string);
        return;
      }
    }
  }

  private known() {
    return { subscribers: this.subscribers, supporters: this.gifters, points: new Map([...this.levels, ...this.points.map((r) => [r.key, r.value] as const)]) };
  }

  private remember(tx: string, user: RoomUser) {
    this.tippers.set(tx, user);
    if (this.tippers.size > 50) this.tippers.delete(this.tippers.keys().next().value as string);
  }

  private line(user: RoomUser, words: string, now: number) {
    this.feed.unshift({ key: `f${(this.feedSeq += 1)}`, user, text: words, at: now });
    if (this.feed.length > 10) this.feed.pop();
  }

  private get paused() {
    return !!this.overlay?.controls?.alertsPaused;
  }

  private alert(type: string, e: RoomEvent, now: number) {
    if (this.paused) return;
    const user = e.user ?? {};
    const who = userKey(user);
    for (const w of this.overlay?.widgets ?? []) {
      const st = this.states.get(w.id);
      const wants = ALERT_OF[w.kind];
      if (!w.enabled || !st?.queue || !wants || wants === 'rule') continue;
      const s = w.settings ?? {};
      const holdMs = clamp(num(s, 'durationMs', 5000), 1500, 20_000);
      if (wants === 'tip') {
        const min = num(s, 'minAmount', 0);
        const say = flag(s, 'showMessage', true) ? e.message : undefined;
        const once = flag(s, 'confirmedOnly', false);
        if (type === 'tip') {
          const n: Notice = { key: `tip:${e.transactionHash || `${who}:${now}`}`, moment: 'tip', users: [user], count: 1, amount: e.amount, message: say, holdMs };
          if (once) {
            for (const [k, h] of st.held) if (now - h.at > CONFIRM_WAIT_MS) st.held.delete(k);
            if (e.transactionHash) st.held.set(e.transactionHash, { n, at: now });
          } else if ((e.amount ?? 0) >= min) st.queue.push(n);
        } else if (type === 'tipConfirmed' && once) {
          const h = st.held.get(e.transactionHash ?? '');
          if (!h) continue;
          st.held.delete(e.transactionHash!);
          if ((e.paidAmount ?? 0) >= min) st.queue.push({ ...h.n, amount: e.paidAmount });
        }
        continue;
      }
      if (type !== wants && !(type === 'giftSub' && wants === 'subscribe')) continue;
      if (type === 'join') {
        // Every reconnect sends a join again. Each person arrives once.
        if (st.seen.has(who)) continue;
        st.seen.add(who);
      }
      const key = type === 'follow' || type === 'join' ? `${type}:${who || now}` : `${type}:${who}:${e.count ?? ''}:${Math.floor(now / 1000)}`;
      st.queue.push({
        key,
        moment: type as Notice['moment'],
        users: [user],
        count: type === 'giftSub' ? (e.count ?? 1) : 1,
        plan: e.planName,
        streak: type === 'share' ? e.count : undefined,
        holdMs,
      });
    }
  }

  fireRule(fired: FiredRule) {
    if (!fired || this.paused) return;
    const now = this.clock();
    for (const w of this.overlay?.widgets ?? []) {
      const st = this.states.get(w.id);
      if (!w.enabled || !st) continue;
      if (w.kind === 'spin_wheel') {
        for (const wheel of fired.wheels) {
          if (wheel.segments.length < 2 || !(wheel.result >= 0) || wheel.result >= wheel.segments.length) continue;
          if (st.wheels.length < 5) st.wheels.push({ ...wheel, user: fired.user });
        }
      } else if (w.kind === 'rule_alert') {
        // Words about where a wheel stopped wait until it has.
        const show = () => fired.alerts.forEach((a) => st.queue?.push({ key: `rule:${(this.titleSeq += 1)}`, moment: 'rule', users: [fired.user], count: 1, text: a.text, holdMs: a.durationMs }));
        if (fired.wheels.length) this.later.push({ at: now + SPIN_MS, run: show });
        else show();
      }
    }
    this.happen({ key: `rule:${fired.ruleId}:${now}`, on: 'rule', value: 1, rule: fired.ruleId });
  }

  /** Something the creator linked an effect or a sequence to. */
  private happen(h: Happening) {
    if (this.paused || this.heard.includes(h.key)) return;
    this.heard.push(h.key);
    if (this.heard.length > 120) this.heard.shift();
    if (this.fx.effects.on) for (const t of this.fx.effects.triggers) if (matches(t, h)) this.effect(t.effect, `${t.id}:${h.key}`);
    this.steps.hear(h);
  }

  private base(metric: 'tips' | 'followers' | 'reactions'): number {
    const s = this.overlay?.stats;
    if (metric === 'tips') return (Number(s?.totalTips) || 0) + this.tips;
    if (metric === 'followers') return (Number(s?.followers) || 0) + this.follows;
    return (Number(s?.reactions) || 0) + this.hearts;
  }

  private counted(metric: 'tips' | 'followers', by: number, now: number) {
    const before = this.base(metric);
    if (metric === 'tips') this.tips += by;
    else this.follows += by;
    const after = before + by;
    for (const w of this.overlay?.widgets ?? []) {
      if (!w.enabled || w.kind !== 'goal_bar') continue;
      const s = w.settings ?? {};
      const mine = text(s, 'metric', 'tips') === 'followers' ? 'followers' : 'tips';
      if (mine !== metric) continue;
      const target = Math.max(1, num(s, 'target', metric === 'tips' ? 1_000_000 : 1000));
      const st = this.states.get(w.id);
      if (st && before < target && after >= target) st.reachedAt = now;
      this.happen({ key: `goal:${w.id}:${target}:${after}`, on: 'goal', from: (before / target) * 100, value: (after / target) * 100 });
    }
  }

  setPoll(poll: PollLike | null, mine: number | null = null) {
    const now = this.clock();
    if (poll && (poll.id !== this.poll?.id || !this.finalAt)) {
      const ends = Date.parse(poll.endsAt);
      // One that was over before it was seen ended when it says. Otherwise this is the moment the last votes came in.
      this.finalAt = !poll.closed ? 0 : poll.id === this.poll?.id ? Math.min(this.wall(), ends + FINAL_WAIT_MS) : Math.min(this.wall(), ends);
    }
    if (poll?.id !== this.poll?.id) {
      this.pollGlides = poll?.options.map((o) => new Glide(poll.total ? o.votes / poll.total : 0)) ?? [];
      this.pollTotal = new Glide(poll?.total ?? 0);
    } else if (poll && this.poll) {
      if (poll.total > this.poll.total) this.hitAt = now;
      poll.options.forEach((o, i) => this.pollGlides[i]?.set(poll.total ? o.votes / poll.total : 0, now));
      this.pollTotal.set(poll.total, now);
    }
    this.poll = poll;
    this.mine = mine;
    if (gameOf(this.fx.game, poll)) this.gamePoll = poll;
  }

  /** A prediction waiting for its answer whose votes this screen never saw: the poll to ask for. */
  get missingPoll(): string | null {
    const g = this.fx.game;
    return g?.id === 'predict' && g.answer < 0 && g.poll && this.poll?.id !== g.poll && this.gamePoll?.id !== g.poll ? g.poll : null;
  }

  recall(poll: PollLike | null) {
    if (poll && gameOf(this.fx.game, poll)) this.gamePoll = poll;
  }

  /** How long a poll has been over. A screen whose clock runs behind goes by when it heard. */
  private overFor(poll: PollLike): number {
    const wall = this.wall();
    return Math.max(0, wall - Date.parse(poll.endsAt), poll === this.poll && this.finalAt ? wall - this.finalAt : 0);
  }

  private finalFor(poll: PollLike): number {
    if (poll === this.poll && this.finalAt) return Math.max(0, this.wall() - this.finalAt);
    return poll.closed ? this.overFor(poll) : Math.max(-1, this.overFor(poll) - FINAL_WAIT_MS);
  }

  /** The poll that should be on screen: open, just finished, or waiting for the creator's answer. */
  get livePoll(): PollLike | null {
    const poll = this.poll ?? (this.fx.game?.id === 'predict' && this.gamePoll?.id === this.fx.game.poll ? this.gamePoll : null);
    if (!poll) return null;
    return this.pollStays(poll) > 0 ? poll : null;
  }

  /** How much longer a poll is on screen, in ms. */
  private pollStays(poll: PollLike): number {
    const wall = this.wall();
    if (!isOver(poll, wall)) return Infinity;
    const game = gameOf(this.fx.game, poll);
    const age = this.overFor(poll);
    if (game?.id !== 'predict') return (game ? GAME_HOLD_MS : POLL_HOLD_MS) - age;
    return game.answer < 0 ? ANSWER_WAIT_MS - age : GAME_HOLD_MS - (wall - this.answeredAt);
  }

  private game() {
    return gameOf(this.fx.game, this.livePoll);
  }

  setSubathon(s: { running: boolean; endsAt: string | null; lastAdd: { seconds: number; at: number } | null } | null) {
    this.subathon = s;
  }

  setHype(train: Train | null) {
    const before = this.train;
    this.train = train;
    if (!train) return;
    if (before && before.startedAt === train.startedAt && train.level > before.level) {
      this.trainUpAt = this.clock();
      this.happen({ key: `hype:${train.startedAt}:${train.level}`, on: 'hype', value: train.level });
    } else if (!before && !train.ended) this.happen({ key: `hype:${train.startedAt}:1`, on: 'hype', value: 1 });
  }

  setTopSupporters(rows: ReadonlyArray<RoomUser & { total: number }>) {
    this.supporters = rows.map((r) => ({ key: userKey(r), user: r, value: Number(r.total) || 0 }));
    for (const r of this.supporters) if (r.key) this.gifters.add(r.key);
  }

  setPointsBoard(rows: ReadonlyArray<RoomUser & { points: number }>) {
    this.points = rows.map((r) => ({ key: userKey(r), user: r, value: Number(r.points) || 0 })).sort((a, b) => b.value - a.value);
    const top = this.points[0]?.key ?? null;
    if (this.kingKey !== null && top && top !== this.kingKey) this.crownedAt = this.clock();
    this.kingKey = top;
  }

  setStreamerLevel(level: { level: number; progressToNext: number; currentStreakWeeks: number } | null) {
    this.level = level;
  }

  setViewerCount(count: number) {
    if (Number.isFinite(count)) this.viewers.set(count, this.clock());
  }

  // ─── Effects ───────────────────────────────────────────────────────────────

  /** Ask for an effect. It may wait its turn, and the same key is only ever shown once. */
  effect(id: EffectId, key: string, widget = '') {
    if (!this.effectsOn || (this.wanted.length >= 4)) return;
    if (this.heard.includes(`fx:${key}:${id}`)) return;
    this.heard.push(`fx:${key}:${id}`);
    if (this.heard.length > 120) this.heard.shift();
    this.wanted.push({ id, seed: hash(`${key}:${id}`) % 99_991, at: 0, target: null, widget });
  }

  /** Bring one widget in again, as if it had just been put up. */
  enter(id: string) {
    const st = this.states.get(id);
    if (st) st.shownAt = this.clock();
  }

  /** An entrance for the creator to look at, whoever is or is not eligible. */
  arrive(users: RoomUser[], tier: Tier) {
    this.arrivals.push({ key: `try-${(this.titleSeq += 1)}`, moment: 'arrival', users: users.slice(0, MAX_FACES), count: users.length, tier, holdMs: 5000 });
  }

  playSequence(s: Sequence) {
    this.steps.play(s);
  }

  cancelSequences() {
    this.steps.cancel();
    this.titles.clear();
  }

  private sound(name: string, volume: number) {
    if (!this.overlay?.controls?.soundsMuted && volume > 0) this.kit.host.play?.(name, volume);
  }

  private tick(now: number) {
    if (now === this.tickedAt) return;
    this.tickedAt = now;
    if (this.later.length) {
      const due = this.later.filter((l) => l.at <= now);
      this.later = this.later.filter((l) => l.at > now);
      due.forEach((l) => l.run());
    }
    this.steps.step(now);
    const came = this.desk.take(this.fx.arrivals, now);
    if (came) this.arrivals.push(came);
    this.effects = this.effects.filter((e) => now - e.at < EFFECT_MS[e.id]);
    if (!this.effectsOn) this.wanted = [];
    while (this.wanted.length && this.effects.length < MAX_EFFECTS) {
      const next = this.wanted[0];
      if (BRIGHT.has(next.id) && now - this.brightAt < EFFECT_MS[next.id] * 0.3 + BRIGHT_GAP_MS) break;
      if (this.effects.some((e) => e.id === next.id)) break;
      this.wanted.shift();
      if (BRIGHT.has(next.id)) this.brightAt = now;
      this.effects.push({ ...next, at: now });
    }
  }

  /** How far to knock the overlay right now, as a share of the frame. */
  shake(now: number): { dx: number; dy: number } {
    const e = this.effects.find((x) => x.id === 'shake');
    if (!e || this.kit.host.reduced()) return { dx: 0, dy: 0 };
    return jolt(now - e.at, e.seed, this.fx.effects.power);
  }

  /** Whether anything is being drawn over the whole frame, in front of the widgets. */
  frontBusy(now: number): boolean {
    this.tick(now);
    return this.effects.length > 0 || this.wanted.length > 0 || this.arrivals.busy || this.desk.waiting || this.titles.busy || this.steps.busy || this.later.length > 0;
  }

  /** Whether a scene is up, or on its way out. */
  backBusy(now: number): boolean {
    return !!this.scene && (!!this.scene.id || (!!this.scene.before && now - this.scene.at < SCENE_MOVE_MS));
  }

  // ─── Painting ──────────────────────────────────────────────────────────────

  private begin(p: Pen, now: number) {
    this.tick(now);
    const k = this.kit;
    k.p = p;
    k.now = now;
    k.wall = this.wall();
    k.reduced = k.host.reduced();
    k.still = k.reduced || !!k.host.still?.();
    return k;
  }

  /** The scene, under everything else. */
  paintBack(p: Pen, w: number, h: number, now: number) {
    const k = this.begin(p, now);
    const sc = this.scene;
    if (!sc || !this.backBusy(now)) return;
    const t = clamp01((now - sc.at) / SCENE_MOVE_MS);
    const style = resolve(PACKS[this.fx.scenes.pack], {});
    const draw = (id: SceneId) => {
      const started = this.overlay?.stats?.startedAt ? Date.parse(this.overlay.stats.startedAt) : NaN;
      paintScene(k, style, id, w, h, {
        setup: this.fx.scenes.setups[id],
        elapsed: Math.max(0, k.wall - (this.fx.scenes.since || k.wall)),
        people: this.people,
        supporters: this.supporters.map((r) => ({ user: r.user, total: r.value })),
        feed: this.feed.map((f) => ({ key: f.key, user: f.user, text: f.text, age: now - f.at, gone: 0 })),
        chat: this.chatLines(now),
        live: Number.isFinite(started) ? Math.max(0, k.wall - started) : -1,
      });
    };
    const move = this.fx.scenes.setups[(sc.id ?? sc.before) as SceneId]?.move ?? 'fade';
    if (sc.before && t < 1) {
      p.save();
      if (sc.id || revealScene(p, move, 1 - t, w, h, k.reduced)) draw(sc.before);
      p.restore();
    }
    if (sc.id) {
      p.save();
      if (revealScene(p, move, t, w, h, k.reduced)) draw(sc.id);
      p.restore();
    }
  }

  /** Effects, entrances and titles, over everything else. */
  paintFront(p: Pen, w: number, h: number, now: number) {
    const k = this.begin(p, now);
    const tall = h > w;
    const px = (r: OverlayRect): Box => ({ x: r.x * w, y: r.y * h, w: r.w * w, h: r.h * h });
    const keep = this.fx.protect.on ? [px(tall ? this.fx.protect.portrait : this.fx.protect.landscape)] : [];
    const pack = PACKS[this.fx.scenes.pack];
    const colors = [pack.accent, pack.accent2 === pack.accent ? '#ffd23f' : pack.accent2, '#ffffff'];
    for (const e of this.effects) {
      const aimed = e.widget ? this.overlay?.widgets.find((x) => x.id === e.widget || x.kind === e.widget) : undefined;
      const target = aimed ? px(tall ? aimed.portrait : aimed.landscape) : keep[0] ?? { x: w * 0.32, y: h * 0.2, w: w * 0.36, h: h * 0.5 };
      paintEffect(k, e.id, now - e.at, e.seed, w, h, { power: this.fx.effects.power, colors, target }, keep);
    }
    const taken = this.taken(tall);
    const queues: Array<[NoticeQueue, Style, OverlayRect[]]> = [
      [this.arrivals, resolve(PACKS[this.fx.arrivals.pack], {}), tall ? ARRIVAL_TALL : ARRIVAL_WIDE],
      [this.titles, resolve(pack, {}), tall ? TITLE_TALL : TITLE_WIDE],
    ];
    for (const [q, style, spots] of queues) {
      const t = q.step(now, style.enterMs, style.exitMs, style.holdMs);
      if (!q.current) continue;
      const spot = freeSpot(spots, taken);
      taken.push(spot);
      paintNotice(k, style, px(spot), q.current, t, q.leaving, q.at);
    }
  }

  private taken(tall: boolean): OverlayRect[] {
    const out = (this.overlay?.widgets ?? [])
      .filter((w) => w.enabled && w.kind !== FX_KIND && w.kind !== 'frame' && !this.hidden(w) && (!isAlert(w.kind) || !!this.states.get(w.id)?.queue?.busy))
      .map((w) => (tall ? w.portrait : w.landscape));
    if (this.fx.protect.on) out.push(tall ? this.fx.protect.portrait : this.fx.protect.landscape);
    return out;
  }

  private chatLines(now: number): W.FeedLine[] {
    return this.chat
      .filter((c) => now - c.at < CHAT_LIFE_MS)
      .map((c) => ({ key: c.key, user: c.user, text: c.text, age: now - c.at, gone: clamp01((now - c.at - CHAT_LIFE_MS + 900) / 900) }));
  }

  /** The style a widget is drawn in, for one that has none of its own but is part of a game. */
  private styleIn(w: OverlayWidget): Style {
    return this.styles.get(w.id) ?? resolve(PACKS[this.fx.scenes.pack], {});
  }

  /** Draw one widget into its box. False when there is nothing of it to see. */
  paintWidget(w: OverlayWidget, p: Pen, b: Box, now: number): boolean {
    if (!(b.w > 1) || !(b.h > 1) || !w.enabled || !this.draws(w) || this.hidden(w)) return false;
    if (this.paused && isAlert(w.kind)) return false;
    const k = this.begin(p, now);
    const s = this.styleIn(w);
    const st = this.state(w.id, w.kind);
    p.save();
    let shown = true;
    if (st.queue) {
      const t = st.queue.step(now, s.enterMs, s.exitMs, s.holdMs);
      shown = !!st.queue.current;
      if (st.queue.current) paintNotice(k, s, b, st.queue.current, t, st.queue.leaving, st.queue.at);
    } else if (w.kind === 'text') {
      shown = this.paintKind(w, k, s, b, st, now);
    } else {
      // It comes in the first time it is drawn, and stays.
      const t = clamp01((now - st.shownAt) / s.enterMs);
      if (applyPose(p, b, s, t, false, k.reduced)) shown = this.paintKind(w, k, s, b, st, now);
      // Nothing to show yet: it comes in when there is.
      if (!shown) st.shownAt = now;
    }
    p.restore();
    return shown;
  }

  private paintKind(w: OverlayWidget, k: Kit, s: Style, b: Box, st: State, now: number): boolean {
    const v = w.settings ?? {};
    const title = text(v, 'title').trim();
    switch (w.kind) {
      case 'goal_bar': {
        const metric = text(v, 'metric', 'tips') === 'followers' ? 'followers' : 'tips';
        const target = Math.max(1, num(v, 'target', metric === 'tips' ? 1_000_000 : 1000));
        const value = this.glide(st, this.base(metric), now, 1100);
        const reached = this.base(metric) >= target;
        W.paintGoal(k, s, b, { title: reached ? k.t('liveOverlay.goalReached') : title || k.t(`liveOverlay.fx.goal.${metric}`), value, target, unit: metric === 'tips' ? k.tokens() : k.t('liveOverlay.followersUnit'), reachedAge: now - st.reachedAt });
        return true;
      }
      case 'top_supporters':
      case 'points_board': {
        if (w.kind === 'points_board' && this.fx.game?.id === 'king') {
          this.paintKingIn(k, s, b, now);
          return true;
        }
        const slots = clamp(Math.floor(num(v, 'count', w.kind === 'points_board' ? 5 : 3)), 1, 10);
        const rows = this.ranked(w.kind).slice(0, slots);
        W.paintRanking(k, s, b, title || k.t(w.kind === 'points_board' ? 'liveOverlay.pointsTitle' : 'liveOverlay.topSupporters'), this.placed(st, rows, now), slots);
        return true;
      }
      case 'viewer_count':
        W.paintCount(k, s, b, this.viewers.get(now), 'eye');
        return true;
      case 'reaction_counter':
        st.hearts = st.hearts.filter((h) => now - h.at < 1700);
        W.paintCount(k, s, b, this.glide(st, this.base('reactions'), now, 600), 'heart', st.hearts.filter((h) => h.at <= now).map((h) => ({ age: now - h.at, seed: h.seed })));
        return true;
      case 'text':
        W.paintLowerThird(k, s, b, text(v, 'text').trim(), text(v, 'subtext').trim(), text(v, 'style', 'plain') !== 'lower_third', now - st.shownAt);
        return true;
      case 'frame':
        W.paintFrame(k, s, b, clamp(num(v, 'thickness', 6), 1, 80));
        return true;
      case 'stream_timer': {
        const from = Date.parse(this.overlay?.stats?.startedAt ?? '');
        W.paintClock(k, s, b, { ms: Number.isFinite(from) ? Math.max(0, k.wall - from) : now - st.shownAt, label: text(v, 'label').trim() });
        return true;
      }
      case 'subathon_timer': {
        const sub = this.subathon;
        if (!sub?.running || !sub.endsAt) return false;
        const left = Math.max(0, Date.parse(sub.endsAt) - k.wall);
        const add = sub.lastAdd;
        const age = add ? k.wall - add.at : 1e9;
        // The clock keeps its old time until the added stretch has flown into it.
        const pending = add && age >= 0 && age < W.LAND_MS && !k.reduced ? add.seconds * 1000 : 0;
        W.paintClock(k, s, b, { ms: Math.max(0, left - pending) + (left > 0 ? 999 : 0), label: text(v, 'label').trim() || k.t('liveOverlay.subathon'), over: left > 0 ? undefined : k.t('liveOverlay.subathonOver'), added: add ? { seconds: add.seconds, age } : null });
        return true;
      }
      case 'event_feed': {
        const slots = clamp(Math.floor(num(v, 'count', 4)), 1, 8);
        W.paintTimeline(k, s, b, title, this.feed.map((f) => ({ key: f.key, user: f.user, text: f.text, age: now - f.at, gone: 0 })), slots);
        return true;
      }
      case 'chat_box': {
        const lines = this.chatLines(now);
        if (!lines.length) return false;
        W.paintChat(k, s, b, lines, clamp(Math.floor(num(v, 'count', 6)), 1, 12), flag(v, 'showAvatars', true));
        return true;
      }
      case 'ticker':
        W.paintTicker(k, s, b, text(v, 'text'), { slow: 0.7, fast: 2.2 }[text(v, 'speed', 'normal')] ?? 1.3);
        return !!text(v, 'text').trim();
      case 'poll':
        return this.paintPollIn(k, s, b, now);
      case 'spin_wheel':
        return this.paintWheelIn(k, s, b, st, now);
      case 'streamer_level': {
        if (!this.level) return false;
        const streak = flag(v, 'showStreak', true) && this.level.currentStreakWeeks > 0 ? k.t('liveOverlay.streak', { count: this.level.currentStreakWeeks }) : '';
        W.paintLevel(k, s, b, this.level.level, this.glide(st, clamp01(Number(this.level.progressToNext) || 0), now, 1200), streak);
        return true;
      }
      case 'tip_jar': {
        st.drops = st.drops.filter((d) => now - d.at < 2200);
        W.paintJar(k, s, b, title || k.t('liveOverlay.tipJar'), this.glide(st, this.base('tips'), now, 1300), Math.max(1, num(v, 'target', 100_000)), st.drops.map((d) => ({ age: now - d.at, seed: d.seed })));
        return true;
      }
      case 'hype_train': {
        const t = this.train;
        if (!t) return false;
        const share = t.ended ? 1 : clamp01(t.into / Math.max(1, t.need));
        const left = Math.max(0, Date.parse(t.expiresAt) - k.wall);
        W.paintHype(k, s, b, {
          level: t.ended ? Math.max(1, t.completed) : t.level,
          share: this.glide(st, share, now, 900),
          left: t.ended ? '' : W.clockText(left + 999),
          upAge: now - this.trainUpAt,
          title: t.ended ? k.t('liveHype.train.ended') : k.t('liveOverlay.fx.hype'),
        });
        return true;
      }
      case 'media': {
        const url = s.image ?? text(v, 'fxImage');
        if (!url) return false;
        W.paintMedia(k, s, b, url, s.sheet);
        return true;
      }
      default:
        return false;
    }
  }

  private glide(st: State, value: number, now: number, ms: number): number {
    if (!st.value) st.value = new Glide(value, ms);
    st.value.set(value, now);
    return st.value.get(now);
  }

  private ranked(kind: string): Row[] {
    return kind === 'points_board' ? this.points : this.supporters;
  }

  private placed(st: State, rows: Row[], now: number): W.RankRow[] {
    const here = new Set(rows.map((r) => r.key));
    for (const key of st.places.keys()) if (!here.has(key)) st.places.delete(key);
    const first = !st.places.size;
    return rows.map((r, rank) => {
      let at = st.places.get(r.key);
      if (!at) {
        // Newcomers come up from under the last row, but the first list is simply there.
        at = { glide: new Glide(first ? rank : rows.length, 700), rank, rose: -1e9 };
        st.places.set(r.key, at);
      } else if (rank < at.rank) at.rose = now;
      at.rank = rank;
      at.glide.set(rank, now);
      return { key: r.key, user: r.user, value: this.kit.count(Math.floor(r.value)), rank, place: this.kit.reduced ? rank : at.glide.get(now), rose: at.rose < 0 ? -1 : now - at.rose };
    });
  }

  private paintPollIn(k: Kit, s: Style, b: Box, now: number): boolean {
    const poll = this.livePoll;
    if (!poll) return false;
    const over = isOver(poll, k.wall);
    k.p.globalAlpha *= clamp01(this.pollStays(poll) / Math.max(1, s.exitMs));
    const ends = Date.parse(poll.endsAt);
    const left = over ? '' : W.clockText(ends - k.wall + 999);
    const shares = poll.options.map((o, i) => (this.poll ? this.pollGlides[i]?.get(now) ?? 0 : poll.total ? o.votes / poll.total : 0));
    const game = this.game();
    if (game) {
      paintGame(k, s, b, game, { poll, shares, total: this.poll ? this.pollTotal.get(now) : poll.total, overAge: over ? this.overFor(poll) : -1, finalAge: over ? this.finalFor(poll) : -1, hitAge: now - this.hitAt, mine: this.mine, left });
      return true;
    }
    const top = Math.max(0, ...poll.options.map((o) => o.votes));
    const votes = k.t('liveOverlay.fx.votes', { count: poll.total, n: k.count(poll.total) });
    W.paintPoll(k, s, b, {
      question: poll.question,
      options: poll.options.map((o, i) => ({ text: o.text, votes: o.votes, share: shares[i], percent: percents(poll)[i] })),
      leaders: new Set(top > 0 ? poll.options.flatMap((o, i) => (o.votes === top ? [i] : [])) : []),
      mine: this.mine,
      foot: over ? `${votes}  ${k.t('liveOverlay.fx.closed')}` : `${votes}  ${left}`,
      closed: over,
    });
    return true;
  }

  private paintWheelIn(k: Kit, s: Style, b: Box, st: State, now: number): boolean {
    if (st.wheel && now - st.wheel.at > SPIN_MS + WHEEL_HOLD_MS) st.wheel = null;
    if (!st.wheel && st.wheels.length) st.wheel = { ...st.wheels.shift()!, at: now };
    const w = st.wheel;
    if (!w) return false;
    const age = now - w.at;
    const out = clamp01((age - (SPIN_MS + WHEEL_HOLD_MS - 300)) / 300);
    k.p.globalAlpha *= clamp01(age / 260) * (1 - out);
    W.paintWheel(k, s, b, w.segments, w.result, age / SPIN_MS, k.name(w.user));
    if (age >= SPIN_MS) k.burst(s, b, age - SPIN_MS, w.result + 2);
    return true;
  }

  private paintKingIn(k: Kit, s: Style, b: Box, now: number) {
    const of = (r: Row | undefined) => (r ? { user: r.user, points: r.value } : null);
    paintKing(k, s, b, { king: of(this.points[0]), next: of(this.points[1]), crownedAge: now - this.crownedAt < 2600 ? now - this.crownedAt : -1 });
  }

  /** King of the Stream, where the creator has no board of their own. */
  paintKing(p: Pen, b: Box, now: number) {
    const k = this.begin(p, now);
    p.save();
    this.paintKingIn(k, resolve(PACKS[this.fx.scenes.pack], {}), b, now);
    p.restore();
  }

  /** What can be tapped in a widget: a poll's answers, a ranking's people. */
  hits(w: OverlayWidget, b: Box): Hit[] {
    if (!this.draws(w) || this.hidden(w)) return [];
    const s = this.styleIn(w);
    if (w.kind === 'poll') {
      const poll = this.livePoll;
      if (!poll) return [];
      const boxes = this.game() ? gameLayout(s.skin.id, b, poll.options.length).choices : W.pollRows(s.skin.id, b, poll.options.length).rows;
      return boxes.map((box, vote) => ({ box, vote }));
    }
    if (w.kind === 'points_board' && this.fx.game?.id === 'king') return this.points[0] ? [{ box: b, user: this.points[0].user }] : [];
    if (w.kind !== 'top_supporters' && w.kind !== 'points_board') return [];
    const slots = clamp(Math.floor(num(w.settings ?? {}, 'count', w.kind === 'points_board' ? 5 : 3)), 1, 10);
    const rows = this.ranked(w.kind).slice(0, slots);
    if (!rows.length) return [];
    const boxes = W.rankingRows(s.skin.id, b, Math.max(rows.length, Math.min(slots, 3)), true);
    return rows.map((r, i) => ({ box: boxes[i], user: r.user }));
  }

  /** A poll's place on a screen people touch: grown, where it was placed small, until every answer is big enough to press. */
  touchable(w: OverlayWidget, b: Box, area: Box): Box {
    if (w.kind !== 'poll') return b;
    const low = Math.min(...this.hits(w, b).map((hit) => hit.box.h));
    if (!Number.isFinite(low) || low <= 0 || low >= TOUCH) return b;
    const h = Math.max(b.h, Math.min((b.h * TOUCH) / low, area.h * 0.7));
    return { ...b, h, y: clamp(b.y - (h - b.h) / 2, area.y, area.y + area.h - h) };
  }

  dispose() {
    this.overlay = null;
    this.states.clear();
    this.styles.clear();
    this.steps.cancel();
    this.effects = [];
    this.wanted = [];
    this.later = [];
  }
}

/** The smallest thing a finger should be asked to hit. */
const TOUCH = 44;

/** The ids of the widgets a client makes up when the creator never placed one. */
export const POLL_ID = 'fx-poll';
export const KING_ID = 'fx-king';

/** Whole numbers that add up to 100. */
function percents(poll: PollLike): number[] {
  if (!poll.total) return poll.options.map(() => 0);
  const exact = poll.options.map((o) => (o.votes / poll.total) * 100);
  const out = exact.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  for (const [, i] of exact.map((v, j) => [v % 1, j] as const).sort((a, b) => b[0] - a[0])) {
    if (left <= 0) break;
    if (!poll.options[i].votes) continue;
    out[i] += 1;
    left -= 1;
  }
  return out;
}

const ARRIVAL_WIDE: OverlayRect[] = [
  { x: 0.3, y: 0.7, w: 0.4, h: 0.13 },
  { x: 0.3, y: 0.05, w: 0.4, h: 0.13 },
  { x: 0.02, y: 0.7, w: 0.36, h: 0.13 },
  { x: 0.62, y: 0.7, w: 0.36, h: 0.13 },
  { x: 0.02, y: 0.4, w: 0.34, h: 0.13 },
  { x: 0.64, y: 0.4, w: 0.34, h: 0.13 },
];
const ARRIVAL_TALL: OverlayRect[] = [0.6, 0.12, 0.7, 0.36, 0.48, 0.24].map((y) => ({ x: 0.08, y, w: 0.84, h: 0.085 }));
const TITLE_WIDE: OverlayRect[] = [0.08, 0.6, 0.36, 0.22].map((y) => ({ x: 0.24, y, w: 0.52, h: 0.18 }));
const TITLE_TALL: OverlayRect[] = [0.2, 0.58, 0.4, 0.1].map((y) => ({ x: 0.06, y, w: 0.88, h: 0.12 }));

/** How far past its box a widget may paint, so a halo or a spark is not cut by a straight edge. */
export const bleedOf = (w: number, h: number) => Math.min(h, w * 0.4) * 0.4;

const overlap = (a: OverlayRect, b: OverlayRect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** The first place nothing else is using, or the one that covers least. */
export function freeSpot(spots: OverlayRect[], taken: OverlayRect[]): OverlayRect {
  let best = spots[0];
  let least = Infinity;
  for (const s of spots) {
    const covered = taken.reduce((sum, r) => sum + overlap(s, r), 0);
    if (covered < 1e-6) return s;
    if (covered < least) {
      least = covered;
      best = s;
    }
  }
  return best;
}
