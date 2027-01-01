import { expectAt } from '../../__mocks__/overlayTestPen';
import type { OverlayWidget } from '../../libs/live-overlay/types';
import { EFFECTS, GAMES, SCENE_IDS, emptyFx, packFx, type StudioFx } from '../../libs/live-overlay/fx/config';
import { CONTROLS, EFFECT_MS, around, jolt } from '../../libs/live-overlay/fx/effects';
import { PACKS, PACK_IDS, type PackId } from '../../libs/live-overlay/fx/packs';
import { Stage } from '../../libs/live-overlay/fx/stage';
import { contrast } from '../../libs/live-overlay/fx/pen';
import { pagesOf } from '../../libs/live-overlay/fx/widgets';
import { discSlot } from '../../libs/live-overlay/fx/games';
import { OVERLAY_KINDS } from '../../libs/live-overlay/registry';
import { noteHost, notePen } from '../../__mocks__/overlayTestPen';

const WALL = 1_700_000_000_000;
const LONG = 'Maximiliana Featherstonehaugh-Cholmondeley of Lower Saxony';
const people = ['Mira', LONG, 'محمد العربي', 'Bo', '東京太郎', 'Lena'].map((displayName, i) => ({ displayName, username: `user${i}`, address: `0x${i}` }));
const full = { x: 0, y: 0, w: 1, h: 1 };
const widget = (kind: string, pack: string, settings: Record<string, unknown> = {}, id = 'w1'): OverlayWidget => ({
  id, kind, enabled: true, z: 1, landscape: full, portrait: full, settings: { ...(kind === 'tip_alert' ? { style: 'banner' } : {}), ...settings, fxPack: pack },
});

function scene(widgets: OverlayWidget[], fx: StudioFx = emptyFx(), host = noteHost()) {
  const time = { now: 1000 };
  const stage = new Stage(host, { clock: () => time.now, wall: () => WALL + time.now });
  const overlay = { widgets: packFx(widgets, fx), stats: { totalTips: 41_000, followers: 1200, reactions: 90, startedAt: new Date(WALL - 3.9e6).toISOString() } };
  stage.setOverlay(overlay);
  return { stage, time, overlay };
}

/** Everything a stream can have going on, so no widget has an empty excuse. */
function busy(stage: Stage, rows = people) {
  stage.setTopSupporters(rows.map((u, i) => ({ ...u, total: 1_250_000 / (i + 1) })));
  stage.setPointsBoard(rows.map((u, i) => ({ ...u, points: 4200 - i * 300 })));
  stage.setStreamerLevel({ level: 12, progressToNext: 0.4, currentStreakWeeks: 3 });
  stage.setViewerCount(1234);
  stage.setSubathon({ running: true, endsAt: new Date(WALL + 7.2e6).toISOString(), lastAdd: { seconds: 60, at: WALL } });
  stage.setHype({ level: 2, completed: 1, into: 300, need: 1000, startedAt: new Date(WALL - 1000).toISOString(), expiresAt: new Date(WALL + 2e5).toISOString() });
  stage.setPoll({ id: 'p1', question: `What should ${LONG} play next?`, options: [{ text: LONG, votes: 30 }, { text: 'Two', votes: 12 }, { text: 'Three', votes: 0 }], total: 42, endsAt: new Date(WALL + 6e4).toISOString(), closed: false }, 1);
  const user = rows[1 % rows.length];
  for (const type of ['follow', 'share', 'join']) stage.publish({ type, user });
  stage.publish({ type: 'subscribe', user, planName: LONG });
  stage.publish({ type: 'tip', user, amount: 1_250_000, message: LONG, transactionHash: '0xt' });
  stage.publish({ type: 'tipConfirmed', user, paidAmount: 1_250_000, address: user.address, transactionHash: '0xt' });
  stage.publish({ type: 'chat', id: 'c1', text: `${LONG} ${LONG}`, user });
  stage.publish({ type: 'reaction', reactionType: 'heart', taps: 4, user });
  stage.fireRule({ ruleId: 'r1', user, alerts: [{ text: LONG, durationMs: 5000 }], wheels: [{ segments: ['A', LONG, 'C'], result: 1 }] });
}

/** The sizes a widget really gets: wide, narrow, a tall phone column, a small corner. */
const SIZES = [[480, 96], [260, 180], [200, 420], [120, 44]] as const;
const SETTINGS: Record<string, Record<string, unknown>> = { text: { text: LONG, subtext: LONG }, media: {} };

describe('every pack on every widget', () => {
  const drawn = OVERLAY_KINDS.filter((k) => k !== 'media');
  it('covers all the widgets a creator can add', () => {
    expect(drawn).toHaveLength(23);
    expect(PACK_IDS).toHaveLength(13);
  });

  it.each(PACK_IDS)('%s draws each one at every size, busy and empty', (pack) => {
    for (const kind of drawn) {
      for (const [w, h] of SIZES) {
        for (const full of [true, false]) {
          const at = `${pack} ${kind} ${w}x${h} ${full ? 'busy' : 'empty'}`;
          const { stage, time, overlay } = scene([widget(kind, pack, SETTINGS[kind])]);
          if (full) busy(stage);
          const one = overlay.widgets[0];
          let ink = 0;
          for (const ms of [0, 300, 1500, 6000, 900]) {
            time.now += ms;
            const { pen, notes } = notePen();
            stage.paintWidget(one, pen, { x: 0, y: 0, w, h }, time.now);
            expectAt(notes.bad, at).toEqual([]);
            expectAt(notes.depth, at).toBe(0);
            expectAt(notes.calls, at).toBeLessThan(6000);
            ink += notes.calls;
          }
          if (full) expectAt(ink, at).toBeGreaterThan(5);
        }
      }
    }
  });

  it('keeps long names inside the widget once it has settled', () => {
    for (const pack of PACK_IDS) {
      for (const kind of ['follow_alert', 'share_alert', 'subscribe_alert', 'join_alert', 'tip_alert', 'top_supporters', 'goal_bar', 'poll', 'points_board', 'text']) {
        const { stage, time, overlay } = scene([widget(kind, pack, { ...SETTINGS[kind], title: LONG })]);
        busy(stage);
        for (const ms of [0, 1500, 900]) {
          time.now += ms;
          const { pen, notes } = notePen();
          stage.paintWidget(overlay.widgets[0], pen, { x: 0, y: 0, w: 420, h: 160 }, time.now);
          if (time.now < 3000) continue;
          for (const t of notes.texts) {
            expectAt(t.x, `${pack} ${kind} "${t.text}"`).toBeGreaterThan(-6);
            expectAt(t.x + t.w, `${pack} ${kind} "${t.text}"`).toBeLessThan(426);
          }
        }
      }
    }
  });

  it('gives each pack its own letters, shape and movement, not just colours', () => {
    const of = (id: PackId) => PACKS[id];
    expect(new Set(PACK_IDS.map((id) => of(id).display)).size).toBeGreaterThanOrEqual(11);
    expect(new Set(PACK_IDS.map((id) => `${of(id).arrangement}`)).size).toBe(13);
    expect(new Set(PACK_IDS.map((id) => `${of(id).enter}|${of(id).ease}|${of(id).particles}`)).size).toBe(13);
    for (const id of PACK_IDS) expectAt(contrast(of(id).ink, of(id).base), id).toBeGreaterThan(4.5);
  });
});

describe('what an event does', () => {
  it('leaves widgets without a pack alone', () => {
    const plain = { ...widget('goal_bar', 'gold'), settings: { metric: 'tips' } };
    const { stage } = scene([plain]);
    expect(stage.draws(plain)).toBe(false);
  });

  it('stays bounded through a burst', () => {
    const { stage, time, overlay } = scene(OVERLAY_KINDS.filter((k) => k !== 'media').map((k, i) => widget(k, PACK_IDS[i % 13], SETTINGS[k], `w${i}`)));
    for (let i = 0; i < 5000; i++) {
      const user = { displayName: `Viewer ${i}`, address: `0xb${i}` };
      stage.publish({ type: 'join', user });
      stage.publish({ type: 'follow', user });
      stage.publish({ type: 'reaction', reactionType: 'heart', taps: 9, user });
      stage.publish({ type: 'chat', id: `m${i}`, text: 'hello', user });
      stage.publish({ type: 'tip', user, amount: i + 1, transactionHash: `0x${i}` });
    }
    let calls = 0;
    for (let f = 0; f < 60; f++) {
      time.now += 33;
      const { pen, notes } = notePen();
      for (const w of overlay.widgets) stage.paintWidget(w, pen, { x: 0, y: 0, w: 320, h: 120 }, time.now);
      stage.paintFront(pen, 1280, 720, time.now);
      expect(notes.bad).toEqual([]);
      calls = Math.max(calls, notes.calls);
    }
    expect(calls).toBeLessThan(40_000);
    // And it all drains: nothing is still queued long after the last event.
    for (let i = 0; i < 400; i++) stage.paintFront(notePen().pen, 1280, 720, (time.now += 500));
    expect(stage.frontBusy(time.now)).toBe(false);
  });

  it('counts a gift once, however often it is heard', () => {
    const { stage, time, overlay } = scene([widget('goal_bar', 'minimal', { metric: 'tips', target: 100_000 })]);
    const paint = () => {
      stage.paintWidget(overlay.widgets[0], notePen().pen, { x: 0, y: 0, w: 600, h: 90 }, (time.now += 3000));
      const { pen, notes } = notePen();
      stage.paintWidget(overlay.widgets[0], pen, { x: 0, y: 0, w: 600, h: 90 }, (time.now += 3000));
      return notes.texts.map((t) => t.text).join('');
    };
    paint();
    const tip = { type: 'tip', user: people[0], amount: 500, transactionHash: '0xaa' };
    const paid = { type: 'tipConfirmed', paidAmount: 500, address: '0x0', transactionHash: '0xaa' };
    stage.publish(tip);
    stage.publish(paid);
    const once = paint();
    expect(once).toContain('41,500');
    stage.publish(paid);
    stage.publish(tip);
    expect(paint()).toBe(once);
  });

  it('one stage never touches another', () => {
    const a = scene([widget('follow_alert', 'gold')]);
    const b = scene([widget('follow_alert', 'gold')]);
    a.stage.publish({ type: 'follow', user: people[0] });
    const draw = (s: typeof a) => {
      s.time.now += 900;
      const { pen, notes } = notePen();
      s.stage.paintWidget(s.overlay.widgets[0], pen, { x: 0, y: 0, w: 400, h: 100 }, s.time.now);
      s.time.now += 900;
      s.stage.paintWidget(s.overlay.widgets[0], pen, { x: 0, y: 0, w: 400, h: 100 }, s.time.now);
      return notes.texts.length;
    };
    expect(draw(a)).toBeGreaterThan(0);
    expect(draw(b)).toBe(0);
  });
});

describe('effects', () => {
  it('keeps off the protected part of the picture and the player controls', () => {
    const keep = { x: 400, y: 100, w: 300, h: 300 };
    const parts = around({ x: 0, y: 0, w: 1280, h: 720 * (1 - CONTROLS) }, [keep]);
    const area = parts.reduce((n, p) => n + p.w * p.h, 0);
    expect(area).toBeCloseTo(1280 * 720 * (1 - CONTROLS) - 300 * 300, 3);
    for (const p of parts) {
      expect(p.y + p.h).toBeLessThanOrEqual(720 * (1 - CONTROLS) + 1e-6);
      expect(p.x < keep.x + keep.w && p.x + p.w > keep.x && p.y < keep.y + keep.h && p.y + p.h > keep.y).toBe(false);
    }
  });

  it.each(EFFECTS)('%s draws cleanly both ways up and ends', (id) => {
    for (const [w, h] of [[1920, 1080], [1080, 1920]]) {
      const { stage, time } = scene([]);
      stage.effect(id, 'k');
      expect(stage.frontBusy(time.now)).toBe(true);
      for (let at = 0; at < EFFECT_MS[id]; at += EFFECT_MS[id] / 12) {
        const { pen, notes } = notePen();
        stage.paintFront(pen, w, h, 1000 + at);
        expect(notes.bad).toEqual([]);
        expect(notes.depth).toBe(0);
        expect(notes.calls).toBeLessThan(12_000);
      }
      expect(stage.frontBusy(1000 + EFFECT_MS[id] + 1)).toBe(false);
    }
  });

  it('never starts two bright ones close together, however many are asked for', () => {
    const { stage } = scene([]);
    for (const id of ['lightning', 'fireworks', 'shatter', 'stars'] as const) stage.effect(id, 'burst');
    const seen = new Map<string, number>();
    for (let now = 1000; now < 30_000; now += 33) {
      stage.frontBusy(now);
      for (const e of (stage as unknown as { effects: Array<{ id: string; at: number }> }).effects) if (!seen.has(e.id)) seen.set(e.id, e.at);
    }
    const starts = [...seen.values()].sort((a, b) => a - b);
    expect(starts).toHaveLength(4);
    starts.slice(1).forEach((at, i) => expect(at - starts[i]).toBeGreaterThanOrEqual(1200));
  });

  it('holds still for people who asked for less motion', () => {
    const { stage, time } = scene([], emptyFx(), noteHost({ reduced: () => true }));
    stage.effect('shake', 'a');
    stage.effect('fireworks', 'b');
    stage.frontBusy(time.now);
    expect(stage.shake(time.now + 200)).toEqual({ dx: 0, dy: 0 });
    const { pen, notes } = notePen();
    stage.paintFront(pen, 1280, 720, time.now + 200);
    // Edge tints only: three soft strips for each, nothing that flies.
    expect(notes.calls).toBeLessThan(40);
  });

  it('shakes by a hundredth of the frame at most, and stops', () => {
    for (let age = 0; age <= EFFECT_MS.shake; age += 10) {
      const j = jolt(age, 7, 1);
      expect(Math.max(Math.abs(j.dx), Math.abs(j.dy))).toBeLessThanOrEqual(0.0121);
    }
    expect(jolt(EFFECT_MS.shake, 7, 1)).toEqual({ dx: 0, dy: 0 });
  });

  it('stays off when the viewer switched effects off', () => {
    const { stage, time } = scene([]);
    stage.effectsOn = false;
    stage.effect('snow', 'a');
    expect(stage.frontBusy(time.now)).toBe(false);
  });
});

describe('scenes and games', () => {
  it.each(SCENE_IDS)('%s draws in every pack, both ways up, with and without people', (id) => {
    for (const pack of PACK_IDS) {
      for (const crowd of [true, false]) {
        for (const [w, h] of [[1920, 1080], [1080, 1920]]) {
          const fx = emptyFx();
          fx.scenes = { active: id, since: WALL, pack, setups: { [id]: { title: LONG, subtitle: LONG, names: [LONG, 'Bo'], minutes: 5, move: 'wipe' } } };
          const { stage, time } = scene([], fx);
          if (crowd) busy(stage);
          for (const ms of [0, 400, 2000]) {
            time.now += ms;
            const { pen, notes } = notePen();
            stage.paintBack(pen, w, h, time.now);
            expectAt(notes.bad, `${id} ${pack}`).toEqual([]);
            expect(notes.depth).toBe(0);
            if (ms !== 2000) continue;
            expect(notes.calls).toBeGreaterThan(5);
            for (const t of notes.texts) {
              expectAt(t.x, `${id} ${pack} ${w} "${t.text}"`).toBeGreaterThan(-w * 0.01);
              expectAt(t.x + t.w, `${id} ${pack} ${w} "${t.text}"`).toBeLessThan(w * 1.01);
            }
          }
        }
      }
    }
  });

  it.each(GAMES)('%s draws at zero, one and many votes, before and after it ends', (id) => {
    const votes: number[][] = [[0, 0, 0], [1, 0, 0], [900, 870, 12]];
    for (const pack of PACK_IDS) {
      for (const v of votes) {
        for (const closed of [false, true]) {
          const fx = emptyFx();
          fx.scenes.pack = pack;
          fx.game = { id, poll: 'p1', answer: closed ? 1 : -1, hits: 100 };
          const kind = id === 'king' ? 'points_board' : 'poll';
          const { stage, time, overlay } = scene([widget(kind, pack)], fx);
          if (v[0]) stage.setPointsBoard(people.map((u, i) => ({ ...u, points: 100 - i })));
          const options = v.slice(0, id === 'teams' ? 2 : 3).map((n, i) => ({ text: `Side ${i}`, votes: n }));
          stage.setPoll({ id: 'p1', question: 'Who wins?', options, total: options.reduce((n, o) => n + o.votes, 0), endsAt: new Date(WALL + 1e6).toISOString(), closed }, 0);
          for (const ms of [0, 1000, 3000, 3000]) {
            time.now += ms;
            const { pen, notes } = notePen();
            stage.paintWidget(overlay.widgets[0], pen, { x: 0, y: 0, w: 420, h: 240 }, time.now);
            expectAt(notes.bad, `${id} ${pack} ${v} ${closed}`).toEqual([]);
            expect(notes.depth).toBe(0);
          }
        }
      }
    }
  });
});

describe('games that many screens follow', () => {
  const poll = (votes: number[], over = {}) => ({ id: 'p1', question: 'q', options: votes.map((v, i) => ({ text: `Side ${i}`, votes: v })), total: votes.reduce((a, b) => a + b, 0), endsAt: new Date(WALL + 5000).toISOString(), closed: false, ...over });
  const play = (id: 'discs' | 'predict', answer = -1) => {
    const fx = emptyFx();
    fx.game = { id, poll: 'p1', answer, hits: 100 };
    return fx;
  };
  const words = (stage: Stage, w: OverlayWidget, now: number) => {
    const { pen, notes } = notePen();
    return stage.paintWidget(w, pen, { x: 0, y: 0, w: 420, h: 240 }, now) ? notes.texts.map((t) => t.text).join('|') : null;
  };

  it('the disc falls by the last votes, not by what was heard before them', () => {
    const { stage, time, overlay } = scene([widget('poll', 'arena')], play('discs'));
    const early = poll([900, 0, 0]);
    const last = poll([0, 0, 900], { closed: true });
    expect(discSlot(early)).not.toBe(discSlot(last));
    stage.setPoll(early);
    time.now = 5400;
    expect(words(stage, overlay.widgets[0], time.now)).toContain('dropping');
    stage.setPoll(last);
    time.now = 5400 + 3600;
    expect(words(stage, overlay.widgets[0], time.now)).toContain('dropping');
    time.now = 5400 + 3900;
    expect(words(stage, overlay.widgets[0], time.now)).toContain('wins Side 2');
  });

  it('a screen whose clock runs behind still sees it land', () => {
    const { stage, time, overlay } = scene([widget('poll', 'arena')], play('discs'));
    const ends = { endsAt: new Date(WALL + 300_000).toISOString() };
    stage.setPoll(poll([5, 0, 0], ends));
    stage.setPoll(poll([5, 0, 0], { ...ends, closed: true }));
    time.now += 4000;
    expect(words(stage, overlay.widgets[0], time.now)).toContain('wins Side 0');
    time.now += 20_000;
    expect(words(stage, overlay.widgets[0], time.now)).toBeNull();
  });

  it('someone who comes in while a prediction is locked is shown it, and later its answer', () => {
    const { stage, time, overlay } = scene([widget('poll', 'arena')], play('predict'));
    expect(stage.missingPoll).toBe('p1');
    stage.recall(poll([4, 2], { closed: true, endsAt: new Date(WALL - 600_000).toISOString() }));
    stage.setPoll(null);
    expect(stage.missingPoll).toBeNull();
    time.now += 3000;
    expect(words(stage, overlay.widgets[0], time.now)).toContain('locked');
    stage.setOverlay({ ...overlay, widgets: packFx([widget('poll', 'arena')], play('predict', 1)) });
    time.now += 1000;
    expect(words(stage, overlay.widgets[0], time.now)).toContain('right');
  });

  it('does not play an answer that was given before the page opened', () => {
    const { stage, time, overlay } = scene([widget('poll', 'arena')], play('predict', 1));
    expect(stage.missingPoll).toBeNull();
    stage.setPoll(poll([4, 2], { closed: true, endsAt: new Date(WALL - 600_000).toISOString() }));
    time.now += 3000;
    expect(words(stage, overlay.widgets[0], time.now)).toBeNull();
  });
});

describe('a poll in a widget that was already there', () => {
  it('comes in when it opens and fades out when its time is up', () => {
    const { stage, time, overlay } = scene([widget('poll', 'minimal')]);
    const look = () => {
      const { pen, notes } = notePen();
      stage.paintWidget(overlay.widgets[0], pen, { x: 0, y: 0, w: 420, h: 240 }, time.now);
      return notes.texts.length ? Math.max(...notes.alphas) : 0;
    };
    for (let i = 0; i < 20; i++) {
      time.now += 1000;
      expect(look()).toBe(0);
    }
    stage.setPoll({ id: 'p', question: 'q', options: [{ text: 'a', votes: 1 }, { text: 'b', votes: 0 }], total: 1, endsAt: new Date(WALL + time.now + 5000).toISOString(), closed: false });
    time.now += 40;
    expect(look()).toBeLessThan(0.7);
    time.now += 2000;
    expect(look()).toBe(1);
    time.now += 5000 - 2040 + 9960;
    expect(look()).toBeLessThan(0.5);
    time.now += 50;
    expect(look()).toBe(0);
  });
});

describe('an outgoing picture that holds still', () => {
  const still = (host = {}) => noteHost({ still: () => true, ...host });
  const frame = (stage: Stage, w: OverlayWidget, now: number) => {
    const { pen, notes } = notePen();
    stage.paintWidget(w, pen, { x: 0, y: 0, w: 300, h: 60 }, now);
    return JSON.stringify(notes.texts.map((t) => [t.text, Math.round(t.x), Math.round(t.y)]));
  };

  it('looks the same from one picture to the next when nothing happened', () => {
    for (const pack of PACK_IDS) {
      const { stage, time, overlay } = scene([widget('ticker', pack, { text: 'Back at nine' }), widget('viewer_count', pack, {}, 'w2')], emptyFx(), still());
      time.now = 12_000;
      const before = overlay.widgets.slice(0, 2).map((w) => frame(stage, w, time.now));
      time.now += 400;
      expectAt(overlay.widgets.slice(0, 2).map((w) => frame(stage, w, time.now)), pack).toEqual(before);
    }
  });

  it('a long ticker turns its pages, and every word gets its turn', () => {
    const said = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen';
    const { stage, time, overlay } = scene([widget('ticker', 'minimal', { text: said })], emptyFx(), still());
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      time.now += 6000;
      const { pen, notes } = notePen();
      stage.paintWidget(overlay.widgets[0], pen, { x: 0, y: 0, w: 300, h: 60 }, time.now);
      for (const t of notes.texts) t.text.toLowerCase().split(' ').forEach((w) => seen.add(w));
    }
    expect(said.split(' ').filter((w) => !seen.has(w))).toEqual([]);
    expect(pagesOf('a bb ccc', (line) => line.length <= 4)).toEqual(['a bb', 'ccc']);
    expect(pagesOf('unbreakable', () => false)).toEqual(['unbreakable']);
  });

  it('still plays what happens', () => {
    const { stage, time, overlay } = scene([widget('follow_alert', 'arena')], emptyFx(), still());
    stage.publish({ type: 'follow', user: people[0] });
    time.now += 50;
    const a = frame(stage, overlay.widgets[0], time.now);
    time.now += 2000;
    expect(frame(stage, overlay.widgets[0], time.now)).not.toBe(a);
  });
});

describe('voting with a finger', () => {
  it('grows a poll that was placed small until every answer can be pressed', () => {
    for (const pack of PACK_IDS) {
      const poll = widget('poll', pack, {}, 'p');
      const { stage } = scene([poll]);
      busy(stage);
      const area = { x: 0, y: 0, w: 390, h: 693 };
      const box = stage.touchable(poll, { x: 20, y: 480, w: 234, h: 200 }, area);
      expectAt(box.y + box.h, pack).toBeLessThanOrEqual(area.h);
      for (const hit of stage.hits(poll, box)) expectAt(hit.box.h, pack).toBeGreaterThan(42);
      const roomy = { x: 0, y: 0, w: 390, h: 600 };
      expectAt(stage.touchable(poll, roomy, { ...area, h: 2000 }), pack).toEqual(roomy);
    }
  });
});
