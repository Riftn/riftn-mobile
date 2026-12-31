import { appReady, closeApp } from './samsung';
import { findNext, type Box, type Direction } from './focusFinder';
import { createGameKeys, createPadReader, type PadAction } from './gamepad';
import { onXboxCommand, xboxBridge } from './xbox';

/**
 * The remote, for the web build on Samsung TVs and Vega OS Fire TVs.
 *
 * Android gives a TV app a focus engine and a Back key. A web page has
 * neither, so this supplies both and follows Android's behaviour, which is
 * what every screen in this app was written against:
 *
 * - arrows move focus by position (`focusFinder`);
 * - an element that asks for focus gets it when it appears, unless the viewer
 *   has already moved somewhere else since they last pressed OK or Back;
 * - returning to a screen puts focus back on the tile it was left from;
 * - Back asks each handler, newest first, then pops the screen.
 */
export type RemoteEvent = { eventType: string };

const FOCUSABLE = '[tabindex="0"], input:not([disabled]), textarea:not([disabled])';
/** Focus the element that asks for it. Set by `preferredFocus`. */
const PREFERRED = '[data-tv-focus="1"]';
const GUIDE = '[data-tv-guide="1"]';
/** The side menu: it opens when focused, so it is never picked while a page loads. */
const ASIDE = '[data-tv-aside="1"]';
const TRAP = '[data-tv-trap="1"]';

/** Fastest repeat while an arrow is held down. */
const REPEAT_MS = 110;
/** How long a screen may take to offer something to focus before we pick. */
const SETTLE_MS = 1_200;
/** Kept between a focused tile and the top or bottom of the page. */
const SCROLL_MARGIN = 0.2;

const ARROWS: Record<number, Direction> = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
const KEY = { enter: 13, esc: 27, back: 10009, imeDone: 65376, imeCancel: 65385 };
const MEDIA: Record<number, string> = {
  10252: 'playPause', 415: 'play', 19: 'pause', 413: 'stop', 412: 'rewind', 417: 'fastForward',
  // Fire TV. Its Back key is `esc`.
  179: 'playPause', 227: 'rewind', 228: 'fastForward',
};

const listeners = new Set<(event: RemoteEvent) => void>();
const backHandlers: (() => boolean | null | undefined)[] = [];
let rootBack: (() => boolean) | null = null;

let history: HTMLElement[] = [];
let lastBox: Box | null = null;
let offered: HTMLElement[] = [];
let moved = false;
let lastArrowAt = 0;
let settle: ReturnType<typeof setTimeout> | undefined;
let queued = false;
const lastInGuide = new WeakMap<Element, HTMLElement>();
let handOver: ((event: KeyboardEvent) => void) | null = null;

export function onRemote(listener: (event: RemoteEvent) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function onBack(handler: () => boolean | null | undefined): { remove: () => void } {
  backHandlers.push(handler);
  return {
    remove: () => {
      const i = backHandlers.indexOf(handler);
      if (i >= 0) backHandlers.splice(i, 1);
    },
  };
}

/**
 * While a game is open its frame has the focus and the keys. A key that still
 * lands here is passed on, and nothing here takes the focus back.
 */
export function giveKeysTo(handler: (event: KeyboardEvent) => void): () => void {
  handOver = handler;
  return () => {
    if (handOver === handler) handOver = null;
  };
}

export function setRootBack(handler: (() => boolean) | null): void {
  rootBack = handler;
}

const emit = (eventType: string) => [...listeners].forEach((listener) => listener({ eventType }));

function boxOf(el: Element): Box {
  const { left, top, right, bottom } = el.getBoundingClientRect();
  return { left, top, right, bottom };
}

function isShown(el: HTMLElement): boolean {
  if (!el.isConnected || el.offsetParent === null) return false;
  const { width, height } = el.getBoundingClientRect();
  return width > 0 && height > 0;
}

function current(): HTMLElement | null {
  const el = document.activeElement as HTMLElement | null;
  return el && el !== document.body && el.matches(FOCUSABLE) && isShown(el) ? el : null;
}

function allFocusable(): HTMLElement[] {
  const traps = [...document.querySelectorAll<HTMLElement>(TRAP)].filter(isShown);
  const root: ParentNode = traps.length ? traps[traps.length - 1] : document;
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(isShown);
}

/** An input takes focus closed. OK opens it, so passing over it shows no keyboard. */
const isField = (el: Element | null): el is HTMLInputElement =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

function closeField(el: HTMLInputElement): void {
  el.readOnly = true;
}

function openField(el: HTMLInputElement): void {
  el.readOnly = false;
  // The TV opens its keyboard when a writable field takes focus.
  el.blur();
  el.focus({ preventScroll: true });
}

function reveal(el: HTMLElement): void {
  for (let box = el.parentElement; box; box = box.parentElement) {
    if (box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY)) {
      const outer = box.getBoundingClientRect();
      const inner = el.getBoundingClientRect();
      const margin = Math.min(outer.height * SCROLL_MARGIN, Math.max(0, (outer.height - inner.height) / 2));
      const above = inner.top - outer.top - margin;
      const below = inner.bottom - outer.bottom + margin;
      const by = above < 0 ? above : below > 0 ? Math.min(below, above) : 0;
      if (Math.abs(by) > 1) box.scrollBy({ top: by, behavior: 'smooth' });
    }
  }
}

/** Rows scroll themselves. This catches a list that does not. */
function revealSideways(el: HTMLElement): void {
  if (document.activeElement !== el) return;
  for (let box = el.parentElement; box; box = box.parentElement) {
    if (box.scrollWidth <= box.clientWidth + 1 || !/auto|scroll/.test(getComputedStyle(box).overflowX)) continue;
    const outer = box.getBoundingClientRect();
    const inner = el.getBoundingClientRect();
    if (inner.left >= outer.left - 1 && inner.right <= outer.right + 1) return;
    box.scrollBy({ left: inner.left - outer.left - outer.width * 0.1, behavior: 'smooth' });
    return;
  }
}

function focus(el: HTMLElement): void {
  if (isField(el)) closeField(el);
  el.focus({ preventScroll: true });
  if (document.activeElement !== el) return;
  reveal(el);
  setTimeout(() => revealSideways(el), 400);
}

function onFocusIn(event: FocusEvent): void {
  const el = event.target as HTMLElement;
  if (!el.matches(FOCUSABLE)) return;
  clearTimeout(settle);
  settle = undefined;
  history = [...history.filter((was) => was !== el && was.isConnected), el].slice(-40);
  lastBox = boxOf(el);
  for (let guide = el.closest(GUIDE); guide; guide = guide.parentElement?.closest(GUIDE) ?? null) {
    lastInGuide.set(guide, el);
  }
}

/** Entering a row lands where the viewer last was in it, or on its first tile. */
function throughGuide(from: HTMLElement | null, to: HTMLElement): HTMLElement {
  const guide = to.closest(GUIDE);
  if (!guide || (from && guide.contains(from))) return to;
  const last = lastInGuide.get(guide);
  if (last && guide.contains(last) && isShown(last)) return last;
  return [...guide.querySelectorAll<HTMLElement>(FOCUSABLE)].find(isShown) ?? to;
}

function move(direction: Direction): void {
  const from = current();
  if (!from) {
    recover(true);
    return;
  }
  // Up and down never cross between the side menu and the page beside it.
  const upDown = direction === 'up' || direction === 'down';
  const side = from.closest(ASIDE);
  const options = allFocusable().filter((el) => el !== from && (!upDown || el.closest(ASIDE) === side));
  const next = options[findNext(boxOf(from), options.map(boxOf), direction)];
  if (next) focus(throughGuide(from, next));
}

/** Something must always hold focus, or OK and the arrows do nothing. */
function recover(now = false): void {
  const options = allFocusable().filter((el) => now || !el.closest(ASIDE));
  const back = [...history].reverse().find((el) => options.includes(el));
  const wanted = options.find((el) => el.matches(PREFERRED));
  const pick = back ?? wanted;
  if (pick) {
    focus(pick);
    return;
  }
  if (now) {
    if (options.length) focus(nearest(options));
    return;
  }
  settle ??= setTimeout(() => {
    settle = undefined;
    if (!current()) recover(true);
  }, SETTLE_MS);
}

function nearest(options: HTMLElement[]): HTMLElement {
  if (!lastBox) return options[0];
  const x = (lastBox.left + lastBox.right) / 2;
  const y = (lastBox.top + lastBox.bottom) / 2;
  const far = (el: HTMLElement) => {
    const b = boxOf(el);
    return ((b.left + b.right) / 2 - x) ** 2 + ((b.top + b.bottom) / 2 - y) ** 2;
  };
  return options.reduce((a, b) => (far(b) < far(a) ? b : a));
}

/** Runs once per frame after the page changes. */
function afterChange(): void {
  queued = false;
  const wants = offered.filter(isShown);
  offered = [];
  if (handOver) return;
  const lost = !current();
  const newest = wants[wants.length - 1];
  if (newest && (lost || !moved)) {
    const options = allFocusable();
    if (options.includes(newest)) {
      focus(newest);
      return;
    }
  }
  if (lost) recover();
}

function onMutation(changes: MutationRecord[]): void {
  for (const change of changes) {
    if (change.type === 'attributes') {
      if (change.attributeName === 'data-tv-focus') offered.push(change.target as HTMLElement);
      continue;
    }
    change.addedNodes.forEach((node) => {
      if (!(node instanceof HTMLElement)) return;
      if (node.matches(PREFERRED)) offered.push(node);
      node.querySelectorAll<HTMLElement>(PREFERRED).forEach((el) => offered.push(el));
    });
  }
  if (queued) return;
  queued = true;
  requestAnimationFrame(afterChange);
}

function goBack(): void {
  moved = false;
  for (const handler of [...backHandlers].reverse()) {
    if (handler()) return;
  }
  if (rootBack?.()) return;
  closeApp();
}

function onKeyDown(event: KeyboardEvent): void {
  if (handOver) {
    event.preventDefault();
    handOver(event);
    return;
  }
  const code = event.keyCode;
  const field = document.activeElement;
  const typing = isField(field) && !field.readOnly;

  if (code === KEY.imeDone || code === KEY.imeCancel) {
    if (isField(field)) closeField(field);
    return;
  }

  const direction = ARROWS[code];
  if (direction) {
    if (typing && (direction === 'left' || direction === 'right')) return;
    event.preventDefault();
    if (typing) closeField(field);
    if (event.repeat) {
      if (event.timeStamp - lastArrowAt < REPEAT_MS) return;
    } else {
      emit(direction);
    }
    lastArrowAt = event.timeStamp;
    moved = true;
    move(direction);
    return;
  }

  if (code === KEY.enter) {
    if (event.repeat) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    moved = false;
    if (isField(field) && !typing) {
      event.preventDefault();
      event.stopPropagation();
      openField(field);
      return;
    }
    emit('select');
    if (!current()) recover(true);
    return;
  }

  if (code === KEY.back || code === KEY.esc) {
    event.preventDefault();
    if (typing) closeField(field);
    else if (!event.repeat) goBack();
    return;
  }

  if (MEDIA[code] && !event.repeat) {
    event.preventDefault();
    emit(MEDIA[code]);
  }
}

/** Both the system and the controller can report a single press of B. */
function connectXbox(): void {
  let backAt = -Infinity;
  let hidden = false;
  const back = () => {
    const now = performance.now();
    if (now - backAt < 220) return;
    backAt = now;
    if (handOver) {
      for (const type of ['keydown', 'keyup']) {
        handOver?.(new KeyboardEvent(type, { key: 'Escape', keyCode: KEY.esc }));
      }
    } else {
      const field = current();
      if (isField(field) && !field.readOnly) closeField(field);
      else goBack();
    }
  };
  const act = (action: PadAction, repeated: boolean) => {
    if (hidden || document.hidden) return;
    if (action === 'back') return back();
    if (handOver) return;
    const field = current();
    if (isField(field) && !field.readOnly) return;
    if (action === 'select') {
      moved = false;
      if (isField(field)) return openField(field);
      emit('select');
      if (!field) recover(true);
      else if (current() === field) field.click();
    } else if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
      if (!repeated) emit(action);
      moved = true;
      move(action);
    } else {
      emit(action);
    }
  };
  const reader = createPadReader(act);
  const gameKey = createGameKeys((keyCode, down) => {
    handOver?.(new KeyboardEvent(down ? 'keydown' : 'keyup', { keyCode }));
  });
  let gameOwner: typeof handOver = null;
  let neutral = false;
  let gameArmed = false;
  onXboxCommand((command) => {
    if (command === 'hide' || command === 'show') {
      hidden = command === 'hide';
      reader.reset();
      gameKey(null);
      neutral = gameArmed = false;
      return;
    }
    if (hidden || document.hidden) return;
    if (command === 'back') return back();
    if (!command.startsWith('pad:')) return;
    const action = command === 'pad:neutral' ? null : command.slice(4) as PadAction;
    if (gameOwner !== handOver) {
      gameOwner = handOver;
      gameArmed = neutral;
      reader.reset();
      if (neutral) reader.update(null, performance.now());
      gameKey(null);
    }
    neutral = action === null;
    if (gameOwner) {
      if (neutral) gameArmed = true;
      if (!gameArmed) return;
      if (action === 'back') {
        gameKey(null);
        back();
      } else gameKey(action);
    } else reader.update(action, performance.now());
  });
}

export function startRemote(): void {
  if (typeof document === 'undefined') return;
  if (xboxBridge()) connectXbox();
  appReady();
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', (event) => handOver?.(event), true);
  document.addEventListener('focusin', onFocusIn, true);
  new MutationObserver(onMutation).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-tv-focus', 'style', 'class'],
  });
}

startRemote();
