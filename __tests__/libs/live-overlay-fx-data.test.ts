import { expectAt } from '../../__mocks__/overlayTestPen';
import type { OverlayWidget } from '../../libs/live-overlay/types';
import { LIMIT, MAX, levelStep, byteLength, checkSave, emptyFx, exportPack, importPack, isCreatorMedia, isOverlayFont, isSheet, lookOf, packFx, readFx, styleOf, survived, unpackFx, widgetRoom, withLive, withLook, withPack, type Arrivals, type Sequence, type Step, type StudioFx } from '../../libs/live-overlay/fx/config';
import { inTurns } from '../../libs/live-overlay/fx/turns';
import { hash } from '../../libs/live-overlay/fx/pen';
import { ArrivalDesk, levelFloor, tierOf } from '../../libs/live-overlay/fx/arrivals';
import { History, inSafeZone, reorder, resizeFrom, safeZones, snapMove } from '../../libs/live-overlay/fx/canvas';
import { DISC_ROWS, MAP_COLS, MAP_ROWS, discPath, discSlot, gameOf, territory, winners, type PollLike } from '../../libs/live-overlay/fx/games';
import { isDressed, usesFx } from '../../libs/live-overlay/fx/kinds';
import { MEDIA_LIMITS, inspectMedia } from '../../libs/live-overlay/fx/media';
import { PACK_IDS } from '../../libs/live-overlay/fx/packs';
import { Sequencer } from '../../libs/live-overlay/fx/sequences';

const rect = { x: 0.1, y: 0.1, w: 0.4, h: 0.2 };
const widget = (id: string, over: Partial<OverlayWidget> = {}): OverlayWidget => ({ id, kind: 'goal_bar', enabled: true, z: 1, landscape: rect, portrait: rect, settings: { metric: 'tips', target: 5000 }, ...over });
const MEDIA = `https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/community-media/0x1/overlay/a1.png`;

function rich(): StudioFx {
  return readFx({
    packs: [{ id: 'p1', name: 'Ночь 🌙 “quoted”', base: 'gold', look: { accent: '#ff00aa', enter: 'swing', enterMs: 900, scale: 1.2 } }],
    effects: { on: true, power: 0.55, triggers: [{ id: 't1', on: 'tip', min: 1000, rule: '', effect: 'fireworks' }], fire: { id: 'f1', effect: 'snow', at: 5 } },
    arrivals: { on: true, tiers: { level: true }, vips: ['@Mira', 'sam'], minPoints: 900, cooldownMin: 15, groupSec: 6, pack: 'neon' },
    sequences: [{ id: 's1', on: 'goal', min: 50, rule: '', cooldownSec: 20, enabled: true, steps: [{ kind: 'title', delayMs: 0, value: 'نصف الطريق' }, { kind: 'effect', delayMs: 800, value: 'stars' }] }],
    scenes: { active: 'brb', since: 1_700_000_000_000, pack: 'ink', setups: { brb: { title: 'Kaffee ☕', subtitle: '', names: ['A'], minutes: 7, move: 'iris' } } },
    game: { id: 'race', poll: 'p9', answer: -1, hits: 80 },
    presets: [{ id: 'l1', name: 'Friday', widgets: [widget('a', { settings: { fxPack: 'gold', text: 'x'.repeat(300) } })] }],
    protect: { on: true, landscape: rect, portrait: rect },
  });
}

describe('saving and loading', () => {
  it('comes back the same through the overlay it is saved in', () => {
    const fx = rich();
    const list = packFx([widget('a'), widget('b')], fx);
    const back = JSON.parse(JSON.stringify(list)) as OverlayWidget[];
    expect(unpackFx(back)).toEqual({ fx, state: 'ok' });
    expect(survived(list, back)).toBe(true);
    // Whatever stores it sees only short strings and numbers.
    for (const carrier of back.filter((w) => w.kind === 'studio_fx')) {
      for (const v of Object.values(carrier.settings)) {
        expect(['string', 'number']).toContain(typeof v);
        if (typeof v === 'string') expect(v.length).toBeLessThanOrEqual(400);
      }
    }
  });

  it('still opens what the first form saved', () => {
    const { fonts: _, ...fx } = rich();
    const data = JSON.stringify(fx).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
    const settings: Record<string, unknown> = { v: 1, n: Math.ceil(data.length / 400), sum: hash(data) };
    for (let i = 0; i * 400 < data.length; i++) settings[`d${i}`] = data.slice(i * 400, (i + 1) * 400);
    expect(unpackFx([widget('a'), widget('studio_fx-1', { kind: 'studio_fx', settings })])).toEqual({ fx: rich(), state: 'ok' });
  });

  /** Everything filled to its limit, in letters that cost the most. */
  const fullest = (letter: string): { widgets: OverlayWidget[]; fx: StudioFx } => {
    const long = (n: number) => letter.repeat(Math.ceil(n / letter.length)).slice(0, n);
    const look = { enter: 'swing', exit: 'fade', ease: 'spring', font: 'OverlayAnton', accent: '#ff00aa', enterMs: 900, exitMs: 300, holdMs: 5000, density: 0.4, plate: 0.33, opacity: 0.9, scale: 1.2, shiftX: 0.11, shiftY: 0.12, power: 1.1, volume: 0.5, sound: MEDIA.replace('.png', '.mp3'), image: MEDIA };
    const settings = withLook({ fxPack: 'gold', title: long(60), text: long(200) }, look as never);
    const widgets = Array.from({ length: MAX.presetWidgets }, (_, i) => widget(`w${i}`, { settings }));
    const fx = readFx({
      packs: Array.from({ length: MAX.packs }, (_, i) => ({ id: `p${i}`, name: long(40), base: 'gold', look })),
      effects: { triggers: Array.from({ length: MAX.triggers }, (_, i) => ({ id: `t${i}`, on: 'rule', min: 5, rule: 'r'.repeat(24), effect: 'fireworks' })) },
      arrivals: { on: true, vips: Array.from({ length: MAX.vips }, (_, i) => `viewer_number_${i}`) },
      sequences: Array.from({ length: MAX.sequences }, (_, i) => ({ id: `s${i}`, on: 'tip', steps: Array.from({ length: MAX.steps }, () => ({ kind: 'title', delayMs: 500, value: long(80) })) })),
      scenes: { active: 'brb', setups: Object.fromEntries(['starting', 'chat', 'gameplay', 'interview', 'intermission', 'brb', 'ending'].map((id) => [id, { title: long(60), subtitle: long(120), names: [long(40), long(40), long(40), long(40)], minutes: 5, move: 'iris' }])) },
      presets: [{ id: 'l0', name: 'One', widgets }],
    });
    return { widgets, fx };
  };
  const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

  it.each(['a', 'é', 'ع', '漢', '🌙', '"', '\\', "'", '\n"'])('everything at its limit still saves, written in %j', (letter) => {
    const { widgets, fx } = fullest(letter);
    const sent = packFx(widgets, fx);
    expect(checkSave(sent, fx)).toBeNull();
    for (const w of sent) expect(bytes(w.settings)).toBeLessThanOrEqual(LIMIT.widget);
    expect(bytes(sent)).toBeLessThanOrEqual(LIMIT.overlay);
    expect(sent.length).toBeLessThanOrEqual(LIMIT.widgets);
    expect(unpackFx(JSON.parse(JSON.stringify(sent)))).toEqual({ fx, state: 'ok' });
    expect(new Set(sent.map((w) => w.id)).size).toBe(sent.length);
  });

  it('counts bytes the way the server does', () => {
    for (const text of ['', 'abc', 'é', 'ع漢', '🌙🌙', 'a🌙é漢"\\']) expect(byteLength(text)).toBe(new TextEncoder().encode(text).length);
  });

  it('says what to remove before anything is sent', () => {
    const { widgets, fx } = fullest('a');
    const many = [...widgets, ...widgets.map((w) => ({ ...w, id: `x${w.id}` }))];
    expect(widgetRoom(fx)).toBe(LIMIT.widgets - (packFx(widgets, fx).length - widgets.length));
    expect(checkSave(packFx(many, fx), fx)).toMatchObject({ why: 'widgets', heavy: 'presets' });
    const heavy = { ...fx, presets: [1, 2, 3, 4].map((n) => ({ id: `l${n}`, name: 'x', widgets: widgets.map((w) => ({ ...w, settings: { ...w.settings, text: '漢'.repeat(500) } })) })) };
    expect(checkSave(packFx(widgets, heavy), heavy)).toMatchObject({ why: 'total', heavy: 'presets' });
    expect(checkSave([widget('a', { settings: { text: 'x'.repeat(8200) } })], emptyFx())).toEqual({ why: 'widget', id: 'a', kind: 'goal_bar' });
  });

  it('keeps saved layouts off every screen but the studio', () => {
    const sent = packFx([widget('a')], rich());
    const viewers = sent.filter((w) => w.enabled);
    expect(JSON.stringify(viewers)).not.toContain('Friday');
    expect(unpackFx(viewers)).toEqual({ fx: { ...rich(), presets: [] }, state: 'ok' });
  });

  it('a part that went missing is noticed', () => {
    const { widgets, fx } = fullest('漢');
    const sent = packFx(widgets, fx);
    const shown = sent.filter((w) => w.kind === 'studio_fx' && w.enabled);
    expect(shown.length).toBeGreaterThan(1);
    for (const lost of shown) {
      const back = sent.filter((w) => w !== lost);
      expect(unpackFx(back).state).toBe('damaged');
      expect(survived(sent, back)).toBe(false);
    }
  });

  it('adds nothing to a layout that uses none of it', () => {
    const plain = [widget('a'), widget('b')];
    expect(packFx(plain, emptyFx())).toEqual(plain);
    expect(usesFx(plain)).toBe(false);
    expect(plain.some(isDressed)).toBe(false);
  });

  it('packing twice leaves one carrier', () => {
    const once = packFx([widget('a')], rich());
    expect(packFx(once, rich())).toEqual(once);
  });

  it('says so when the save dropped, cut or changed something', () => {
    const list = packFx([widget('a', { settings: { fxPack: 'gold' } })], rich());
    expect(survived(list, list.filter((w) => w.kind !== 'studio_fx'))).toBe(false);
    expect(survived(list, list.map((w) => (w.id === 'a' ? { ...w, settings: {} } : w)))).toBe(false);
    const cut = list.map((w) => (w.kind === 'studio_fx' ? { ...w, settings: { ...w.settings, d1: String(w.settings.d1).slice(0, 255) } } : w));
    expect(survived(list, cut)).toBe(false);
    expect(unpackFx(cut).state).toBe('damaged');
  });

  it('leaves a newer version alone instead of guessing', () => {
    const list = packFx([], rich()).map((w) => ({ ...w, settings: { ...w.settings, v: 99 } }));
    expect(unpackFx(list)).toEqual({ fx: emptyFx(), state: 'newer' });
  });

  it('never throws on nonsense, and clamps what it keeps', () => {
    for (const bad of [null, 7, 'x', [], { packs: 'no', effects: [], scenes: { active: 'moon' }, game: { id: 'poker' }, sequences: [{}, null, { id: '../..', on: 'tip' }] }]) expect(readFx(bad)).toEqual(emptyFx());
    const fx = readFx({ effects: { power: 99 }, arrivals: { groupSec: -4, vips: Array(500).fill('a') }, sequences: Array(99).fill({ id: 's', on: 'tip', steps: Array(99).fill({ kind: 'title', delayMs: 1e9, value: 'y'.repeat(999) }) }) });
    expect(fx.effects.power).toBe(1);
    expect(fx.arrivals.groupSec).toBe(1);
    expect(fx.arrivals.vips).toHaveLength(MAX.vips);
    expect(fx.sequences).toHaveLength(MAX.sequences);
    expect(fx.sequences[0].steps).toHaveLength(MAX.steps);
    expect(fx.sequences[0].steps[0]).toEqual({ kind: 'title', delayMs: 60_000, value: 'y'.repeat(80) });
    expect(checkSave(packFx([], fx), fx)).toBeNull();
  });

  it('saving a layout keeps the scene, effect and game the stream has now', () => {
    const draft = emptyFx();
    const live = rich();
    const out = withLive(draft, live);
    expect([out.scenes.active, out.scenes.since, out.effects.fire, out.game]).toEqual([live.scenes.active, live.scenes.since, live.effects.fire, live.game]);
    expect(out.sequences).toEqual([]);
  });

  it('keeps a look in the widget and hands back what is the pack\'s own', () => {
    const dressed = withLook(withPack({ metric: 'tips' }, 'neon'), { accent: '#00FF88', enterMs: 99_999, image: 'javascript:alert(1)' });
    expect(dressed).toEqual({ metric: 'tips', fxPack: 'neon', fxAccent: '#00ff88', fxEnterMs: 3000 });
    expect(lookOf(dressed)).toEqual({ accent: '#00ff88', enterMs: 3000 });
    expect(withPack(withLook(dressed, {}), null)).toEqual({ metric: 'tips' });
    expect(styleOf({ fxPack: 'my:gone' })).toBeNull();
    expect(styleOf({ fxPack: 'constructor' })).toBeNull();
    for (const id of PACK_IDS) expect(styleOf({ fxPack: id })?.skin.id).toBe(id);
  });
});

describe('pack files', () => {
  it('goes out and comes back', () => {
    const pack = rich().packs[0];
    expect(importPack(exportPack(pack), 'new1')).toEqual({ ...pack, id: 'new1' });
  });
  it('turns away what is not one', () => {
    expect(importPack('<svg onload=alert(1)>', 'a')).toBe('format');
    expect(importPack('{}', 'a')).toBe('format');
    expect(importPack('x'.repeat(20_001), 'a')).toBe('size');
    expect(importPack('{"format":"riftn-overlay-pack","v":9,"base":"gold"}', 'a')).toBe('newer');
    expect(importPack('{"format":"riftn-overlay-pack","v":1,"base":"nope"}', 'a')).toBe('format');
  });
});

describe('creator files', () => {
  it('takes fonts and sheets only from the overlay service\'s own folder', () => {
    const base = 'https://media.riftn.com/overlay-files/';
    const id = 'ab'.repeat(16);
    expect(isOverlayFont(`${base}${id}.ttf`)).toBe(true);
    expect(isSheet(`${base}${id}-320x180-6-30-66.webp`)).toBe(true);
    for (const bad of [`${base}${id}.woff2`, `${base}${id}.ttf?x`, `https://media.riftn.com.evil.example/overlay-files/${id}.ttf`, `https://media.riftn.com/images/${id}.ttf`, `${base}${id}-0x0-0-0-0.webp`, `${base}../${id}.ttf`]) {
      expectAt(isOverlayFont(bad), bad).toBe(false);
      expectAt(isSheet(bad), bad).toBe(false);
    }
    const look = lookOf({ fxFont: `own:${'a'.repeat(24)}`, fxSheet: `${base}${id}-320x180-6-30-66.webp` });
    expect(look).toEqual({ font: `own:${'a'.repeat(24)}` });
    expect(styleOf({ fxPack: 'gold', fxFont: look.font })?.skin.display).toBe(`own:${'a'.repeat(24)}/OverlayCinzel`);
  });

  it('only loads from the approved public folders', () => {
    expect(isCreatorMedia(MEDIA)).toBe(true);
    for (const bad of [MEDIA.replace('https', 'http'), `${MEDIA}?x=1`, MEDIA.replace('.png', '.svg'), MEDIA.replace('community-media', 'private'), MEDIA.replace('0x1', '..'), 'https://evil.example/a.png', `https://evil.example/${MEDIA}`, 'data:image/png;base64,AA']) expectAt(isCreatorMedia(bad), bad).toBe(false);
  });

  const bytes = (...parts: Array<string | number[]>) => {
    const out = parts.flatMap((p) => (typeof p === 'string' ? Array.from(p, (c) => c.charCodeAt(0)) : p));
    return new Uint8Array([...out, ...Array(Math.max(0, 40 - out.length)).fill(0)]);
  };
  const be = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const png = (w: number, h: number, tail = [...be(0), 73, 69, 78, 68, 0, 0, 0, 0]) => bytes([0x89], 'PNG', [13, 10, 26, 10], be(13), 'IHDR', be(w), be(h), [8, 6, 0, 0, 0], be(0), tail);
  const gif = (frames: number, w = 10) => bytes('GIF89a', [w & 255, w >> 8, 10, 0, 0, 0, 0], Array(frames).fill([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0, 0]).flat(), [0x3b]);

  it('reads the real type, size and frames', () => {
    expect(inspectMedia(png(800, 600))).toMatchObject({ kind: 'png', width: 800, height: 600, alpha: true, animated: false });
    expect(inspectMedia(gif(3))).toMatchObject({ kind: 'gif', frames: 3, animated: true });
    expect(inspectMedia(bytes([0x1a, 0x45, 0xdf, 0xa3], '....webm'))).toMatchObject({ kind: 'webm' });
  });

  it('turns away scripts, disguises and anything too big to play safely', () => {
    expect(inspectMedia(bytes('<svg xmlns="http://www.w3.org/2000/svg"><script>'))).toBe('type');
    expect(inspectMedia(bytes('<!doctype html><script>alert(1)</script>      '))).toBe('type');
    expect(inspectMedia(bytes([0x1a, 0x45, 0xdf, 0xa3], '....matroska'))).toBe('type');
    expect(inspectMedia(png(MEDIA_LIMITS.side + 1, 10))).toBe('dimensions');
    expect(inspectMedia(png(0, 10))).toBe('damaged');
    expect(inspectMedia(png(10, 10, []))).toBe('damaged');
    expect(inspectMedia(gif(MEDIA_LIMITS.frames + 1))).toBe('frames');
    expect(inspectMedia(new Uint8Array(3))).toBe('damaged');
    const big = new Uint8Array(MEDIA_LIMITS.sound + 1);
    big.set([0x49, 0x44, 0x33]);
    expect(inspectMedia(big)).toBe('size');
  });
});

describe('sequences', () => {
  const step = (value: string, delayMs: number): Step => ({ kind: 'title', value, delayMs });
  const seq = (over: Partial<Sequence> = {}): Sequence => ({ id: 's1', on: 'tip', min: 100, rule: '', cooldownSec: 10, enabled: true, steps: [step('a', 0), step('b', 1000), step('c', 500)], ...over });
  const start = (s = seq()) => {
    const ran: string[] = [];
    const q = new Sequencer((x) => ran.push(x.value));
    q.set([s]);
    q.step(0);
    return { q, ran };
  };
  const tip = (key: string, value = 500) => ({ key, on: 'tip' as const, value });

  it('runs its steps in order, each after its own wait', () => {
    const { q, ran } = start();
    q.hear(tip('1'));
    q.step(1);
    expect(ran).toEqual(['a']);
    q.step(999);
    expect(ran).toEqual(['a']);
    q.step(1001);
    q.step(1501);
    expect(ran).toEqual(['a', 'b', 'c']);
    expect(q.busy).toBe(false);
  });

  it('starts once for one moment, and rests before the next', () => {
    const { q, ran } = start(seq({ steps: [step('a', 0)] }));
    q.hear(tip('1'));
    q.step(10);
    q.hear(tip('1'));
    q.hear(tip('2'));
    q.step(20);
    expect(ran).toEqual(['a']);
    q.step(11_000);
    q.hear(tip('1'));
    q.hear(tip('3', 99));
    q.step(11_010);
    expect(ran).toEqual(['a']);
    q.hear(tip('4'));
    q.step(11_020);
    expect(ran).toEqual(['a', 'a']);
  });

  it('a pause holds the wait where it was, and cancelling leaves nothing behind', () => {
    const { q, ran } = start();
    q.hear(tip('1'));
    q.step(500);
    q.pause(true);
    q.step(90_000);
    q.pause(false);
    q.step(90_400);
    expect(ran).toEqual(['a']);
    q.step(90_600);
    expect(ran).toEqual(['a', 'b']);
    q.cancel();
    q.step(200_000);
    expect(ran).toEqual(['a', 'b']);
  });

  it('switching one off stops it, and a goal mark is passed once', () => {
    const { q, ran } = start(seq({ on: 'goal', min: 50, cooldownSec: 0 }));
    q.hear({ key: 'g1', on: 'goal', from: 40, value: 60 });
    q.step(1);
    q.set([seq({ enabled: false })]);
    q.step(9000);
    expect(ran).toEqual(['a']);
    const again = start(seq({ on: 'goal', min: 50, cooldownSec: 0 }));
    again.q.hear({ key: 'g2', on: 'goal', from: 60, value: 70 });
    again.q.step(1);
    expect(again.ran).toEqual([]);
  });
});

describe('entrances', () => {
  const rules: Arrivals = { ...emptyFx().arrivals, on: true, vips: ['mira'], cooldownMin: 10, groupSec: 4, tiers: { subscriber: true, supporter: true, vip: true, level: true }, minPoints: 500 };
  const known = { subscribers: new Set(['0x2', '0x1']), supporters: new Set(['0x3']), points: new Map([['0x4', 500], ['0x5', 499]]) };
  const user = (n: number, username = `u${n}`) => ({ address: `0x${n}`, username, displayName: username });

  it('only gives a tier to someone shown to have it', () => {
    expect(tierOf(user(1, 'Mira'), rules, known)).toBe('vip');
    expect(tierOf(user(2), rules, known)).toBe('subscriber');
    expect(tierOf(user(3), rules, known)).toBe('supporter');
    expect(tierOf(user(4), rules, known)).toBe('level');
    expect(tierOf(user(5), rules, known)).toBeNull();
    expect(tierOf({}, rules, known)).toBeNull();
    expect(tierOf(user(2), { ...rules, on: false }, known)).toBeNull();
    expect(tierOf(user(2), { ...rules, tiers: { ...rules.tiers, subscriber: false } }, known)).toBeNull();
  });

  it('brings people who arrive together in together, and not again until the wait is over', () => {
    const desk = new ArrivalDesk();
    expect(desk.join(user(3), rules, known, 0)).toBe(true);
    expect(desk.join(user(1, 'mira'), rules, known, 1000)).toBe(true);
    expect(desk.join(user(3), rules, known, 1500)).toBe(true);
    expect(desk.take(rules, 3999)).toBeNull();
    expect(desk.take(rules, 4000)).toMatchObject({ count: 2, tier: 'vip' });
    expect(desk.join(user(3), rules, known, 9 * 60_000)).toBe(false);
    expect(desk.join(user(3), rules, known, 10 * 60_000)).toBe(true);
  });
});

describe('what the server says about who came in', () => {
  const rules: Arrivals = { ...emptyFx().arrivals, on: true, cooldownMin: 0, groupSec: 4, minPoints: 500, tiers: { subscriber: true, supporter: true, vip: true, level: true } };
  const known = (over: object) => ({ subscribers: new Set<string>(), supporters: new Set<string>(), points: new Map<string, number>(), ...over });
  const user = { address: '0x9', username: 'nine' };

  it('levels are steps, and never an easier one than the creator asked for', () => {
    expect([0, 1, 3, 10, 99].map(levelFloor)).toEqual([0, 100, 500, 100_000, 100_000]);
    expect([1, 100, 501, 9e9].map(levelStep)).toEqual([100, 100, 1000, 100_000]);
  });

  it('the second word about somebody raises the entrance, and a reconnect never repeats it', () => {
    const desk = new ArrivalDesk();
    expect(desk.join(user, rules, known({ points: new Map([['0x9', 500]]) }), 0)).toBe(true);
    expect(desk.join(user, rules, known({ subscribers: new Set(['0x9']) }), 1500)).toBe(true);
    desk.more(7);
    expect(desk.take(rules, 4000)).toMatchObject({ count: 8, tier: 'subscriber', users: [user] });
    expect(desk.join(user, rules, known({ subscribers: new Set(['0x9']) }), 30_000)).toBe(false);
    expect(desk.join(user, rules, known({ subscribers: new Set(['0x9']) }), 61_000)).toBe(true);
  });
});

describe('games', () => {
  const poll = (votes: number[], over: Partial<PollLike> = {}): PollLike => ({ id: 'poll-7', question: 'q', options: votes.map((v, i) => ({ text: `${i}`, votes: v })), total: votes.reduce((a, b) => a + b, 0), endsAt: '2020-01-01T00:00:00Z', closed: true, ...over });
  const game = (id: 'teams' | 'discs' | 'territory' | 'predict', over = {}) => ({ id, poll: 'poll-7', answer: -1, hits: 10, ...over });

  it('every screen works out the same result from the same votes', () => {
    for (const votes of [[3, 9, 4], [0, 0, 0], [1, 0, 0, 0, 0], [500, 499, 2]]) {
      expect(discSlot(poll(votes))).toBe(discSlot(poll(votes)));
      expect(discPath(poll(votes))).toEqual(discPath(poll(votes)));
      expect(discPath(poll(votes))).toHaveLength(DISC_ROWS + 1);
      expect(Math.floor(discPath(poll(votes))[DISC_ROWS] * votes.length)).toBe(discSlot(poll(votes)));
    }
    expect(territory(poll([5, 3, 2]))).toEqual(territory(poll([5, 3, 2])));
  });

  it('the disc never lands where nobody voted, and lands about as often as people voted', () => {
    const hits = [0, 0, 0];
    for (let i = 0; i < 3000; i++) hits[discSlot(poll([30, 0, 10], { id: `p${i}` }))] += 1;
    expect(hits[1]).toBe(0);
    expect(hits[0] / 3000).toBeGreaterThan(0.7);
    expect(hits[0] / 3000).toBeLessThan(0.8);
  });

  it('shares the whole map out by votes', () => {
    const map = territory(poll([60, 30, 10]));
    expect(map).toHaveLength(MAP_COLS * MAP_ROWS);
    [33, 16.5, 5.5].forEach((n, i) => expect(Math.abs(map.filter((o) => o === i).length - n)).toBeLessThan(1));
    expect(new Set(territory(poll([0, 0])))).toEqual(new Set([-1]));
  });

  it('is an ordinary poll when it is a different one or has the wrong number of answers', () => {
    expect(gameOf(game('teams'), poll([1, 2]))?.id).toBe('teams');
    expect(gameOf(game('teams'), poll([1, 2, 3]))).toBeNull();
    expect(gameOf(game('teams', { poll: 'other' }), poll([1, 2]))).toBeNull();
    expect(gameOf(null, poll([1, 2]))).toBeNull();
  });

  it('a prediction has no winner until the creator says what happened', () => {
    expect(winners(game('predict'), poll([5, 1]), 1e6)).toEqual([]);
    expect(winners(game('predict', { answer: 1 }), poll([5, 1]), 1e6)).toEqual([1]);
  });
});

describe('arranging the layout', () => {
  it('snaps to the frame and to other widgets, and stays inside', () => {
    const near = snapMove({ x: 0.305, y: 0.41, w: 0.4, h: 0.2 }, [], 0.012, 0.012);
    expect(near.rect.x + near.rect.w / 2).toBeCloseTo(0.5);
    expect(near.rect.y + near.rect.h / 2).toBeCloseTo(0.5);
    expect(near.guides).toHaveLength(2);
    expect(snapMove({ x: 0.33, y: 0.7, w: 0.21, h: 0.1 }, [], 0, 0).guides).toEqual([]);
    expect(snapMove({ x: 5, y: -5, w: 0.4, h: 0.2 }, [], 0, 0).rect).toEqual({ x: 0.6, y: 0, w: 0.4, h: 0.2 });
  });

  it('resizing keeps the far corner still and never leaves the frame', () => {
    for (const corner of ['nw', 'ne', 'sw', 'se'] as const) {
      for (const d of [-2, -0.05, 0.05, 2]) {
        const { rect: r } = resizeFrom(rect, corner, d, d, [], 0, 0);
        const east = corner.endsWith('w');
        const south = corner.startsWith('n');
        expect(east ? r.x + r.w : r.x).toBeCloseTo(east ? rect.x + rect.w : rect.x);
        expect(south ? r.y + r.h : r.y).toBeCloseTo(south ? rect.y + rect.h : rect.y);
        expect(r.x).toBeGreaterThanOrEqual(-1e-9);
        expect(r.x + r.w).toBeLessThanOrEqual(1 + 1e-9);
        expect(r.w).toBeGreaterThanOrEqual(0.04 - 1e-9);
      }
    }
    const kept = resizeFrom(rect, 'se', 0.1, 0, [], 0, 0, rect.w / rect.h).rect;
    expect(kept.w / kept.h).toBeCloseTo(2);
  });

  it('knows when a widget lies under the player controls', () => {
    for (const portrait of [true, false]) {
      expect(safeZones(portrait).length).toBeGreaterThan(0);
      expect(inSafeZone({ x: 0.1, y: 0.9, w: 0.2, h: 0.08 }, portrait)).toBe(true);
      expect(inSafeZone({ x: 0.1, y: 0.3, w: 0.2, h: 0.2 }, portrait)).toBe(false);
    }
  });

  it('undoes a drag as one step and redoes it', () => {
    const h = new History<number>();
    h.note(1, 'drag', 0);
    h.note(2, 'drag', 100);
    h.note(3, 'drag', 200);
    h.note(4, 'type', 300);
    expect(h.undo(5)).toBe(4);
    expect(h.undo(4)).toBe(1);
    expect(h.undo(1)).toBeNull();
    expect(h.redo(1)).toBe(4);
    h.note(4, '', 400);
    expect(h.canRedo).toBe(false);
  });

  it('moves one layer past its neighbour', () => {
    const list = [widget('a', { z: 1 }), widget('b', { z: 2 }), widget('c', { z: 3 })];
    const by = (l: OverlayWidget[]) => [...l].sort((x, y) => x.z - y.z).map((w) => w.id).join('');
    expect(by(reorder(list, 'a', 1))).toBe('bac');
    expect(by(reorder(list, 'a', -1))).toBe('abc');
    expect(by(reorder(list, 'c', -1))).toBe('acb');
  });
});

describe('one save at a time', () => {
  it('runs them in order, and a failed one does not hold up the next', async () => {
    const turn = inTurns();
    const order: string[] = [];
    let finish = () => {};
    const first = turn(() => new Promise<void>((resolve, reject) => { order.push('save begins'); finish = () => { order.push('save ends'); reject(new Error('refused')); }; }));
    const second = turn(async () => { order.push('scene begins'); return 'on air'; });
    first.catch(() => undefined);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(order).toEqual(['save begins']);
    finish();
    await expect(first).rejects.toThrow('refused');
    expect(await second).toBe('on air');
    expect(order).toEqual(['save begins', 'save ends', 'scene begins']);
  });
});
