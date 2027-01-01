import type { Host } from '../libs/live-overlay/fx/kit';
import type { Pen } from '../libs/live-overlay/fx/pen';

/**
 * A drawing surface that keeps notes instead of pixels: how much was drawn,
 * whether every number was a real one, and where the words ended up.
 */
export function notePen() {
  const notes = { calls: 0, bad: [] as string[], depth: 0, clips: 0, texts: [] as Array<{ text: string; x: number; y: number; w: number; px: number }>, alphas: [] as number[], moved: 0 };
  type M = [number, number, number, number, number, number];
  let m: M = [1, 0, 0, 1, 0, 0];
  let state: Record<string, unknown> = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', globalAlpha: 1, font: '10px x', shadowBlur: 0, shadowColor: '#000' };
  const stack: Array<[M, Record<string, unknown>]> = [];
  const check = (name: string, args: unknown[]) => {
    notes.calls += 1;
    if (args.some((a) => typeof a === 'number' && !Number.isFinite(a))) notes.bad.push(`${name}(${args.join(',')})`);
  };
  const px = () => Number(/([\d.]+)px/.exec(String(state.font))?.[1] ?? 10);
  const width = (text: string) => Array.from(text).length * px() * 0.52;
  const plain = (name: string) => (...args: unknown[]) => check(name, args);
  const gradient = (name: string) => (...args: unknown[]) => {
    check(name, args);
    return {
      addColorStop: (at: number, color: string) => {
        if (!(at >= 0 && at <= 1) || !color || /NaN|undefined/.test(color)) notes.bad.push(`stop(${at},${color})`);
      },
    };
  };
  const pen: Record<string, unknown> = {
    save: () => { notes.depth += 1; stack.push([m, { ...state }]); },
    restore: () => { notes.depth -= 1; const back = stack.pop(); if (back) [m, state] = back; },
    translate: (x: number, y: number) => { check('translate', [x, y]); m = [m[0], m[1], m[2], m[3], m[4] + m[0] * x + m[2] * y, m[5] + m[1] * x + m[3] * y]; },
    scale: (x: number, y: number) => { check('scale', [x, y]); m = [m[0] * x, m[1] * x, m[2] * y, m[3] * y, m[4], m[5]]; },
    rotate: (a: number) => { check('rotate', [a]); const c = Math.cos(a); const s = Math.sin(a); m = [m[0] * c + m[2] * s, m[1] * c + m[3] * s, m[2] * c - m[0] * s, m[3] * c - m[1] * s, m[4], m[5]]; },
    clip: () => { notes.clips += 1; check('clip', []); },
    arc: (x: number, y: number, r: number, a: number, b: number) => { check('arc', [x, y, r, a, b]); if (r < 0) notes.bad.push(`arc radius ${r}`); },
    createLinearGradient: gradient('linear'),
    createRadialGradient: gradient('radial'),
    measureText: (text: string) => ({ width: width(text) }),
    fillText: (text: string, x: number, y: number) => {
      check('fillText', [x, y]);
      notes.alphas.push(Number(state.globalAlpha));
      if (/undefined|NaN|\[object/.test(text)) notes.bad.push(`text ${text}`);
      notes.texts.push({ text, x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5], w: width(text) * Math.hypot(m[0], m[1]), px: px() * Math.hypot(m[2], m[3]) });
    },
  };
  for (const name of ['beginPath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'closePath', 'rect', 'fill', 'stroke', 'fillRect', 'drawImage']) pen[name] = plain(name);
  for (const key of Object.keys(state)) {
    Object.defineProperty(pen, key, {
      get: () => state[key],
      set: (v) => {
        if (typeof v === 'number' && !Number.isFinite(v)) notes.bad.push(`${key}=${v}`);
        if (typeof v === 'string' && /NaN|undefined/.test(v)) notes.bad.push(`${key}=${v}`);
        state[key] = v;
      },
    });
  }
  return { pen: pen as unknown as Pen, notes };
}

export function noteHost(over: Partial<Host> = {}): Host {
  return {
    t: (key, o) => `${key.split('.').pop()}${o?.name ? ` ${o.name}` : ''}`,
    count: (n) => (n > 999 ? `${(n / 1000).toFixed(1)}K` : String(Math.round(n))),
    money: (n) => Math.round(n).toLocaleString('en'),
    tokens: () => 'tokens',
    avatarUrl: () => null,
    pictures: { get: () => null },
    reduced: () => false,
    ...over,
  };
}

/** `expect` that says which of many cases it was looking at. */
export function expectAt(value: unknown, at: string): jest.JestMatchers<any> {
  return new Proxy(expect(value) as any, {
    get: (matchers, name) => (...args: unknown[]) => {
      try {
        return matchers[name](...args);
      } catch (err) {
        (err as Error).message = `${at}: ${(err as Error).message}`;
        throw err;
      }
    },
  });
}
