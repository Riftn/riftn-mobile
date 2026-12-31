import type { Direction } from './focusFinder';

export type PadAction = Direction | 'select' | 'back' | 'playPause' | 'rewind' | 'fastForward';
const isArrow = (action: PadAction) => ['left', 'right', 'up', 'down'].includes(action);

const gameKeys: Partial<Record<PadAction, number>> = {
  up: 38, down: 40, left: 37, right: 39, select: 13, back: 27,
};

/**
 * A held button must never accept another prompt. After an overlay or game
 * returns control, wait for the stick and buttons to be released together.
 */
export function createPadReader(send: (action: PadAction, repeated: boolean) => void) {
  let previous: PadAction | null = null;
  let repeatAt = 0;
  let armed = false;
  return {
    reset() {
      previous = null;
      armed = false;
    },
    update(action: PadAction | null, now: number) {
      if (!action) {
        previous = null;
        armed = true;
        return;
      }
      if (!armed) return;
      if (action !== previous) {
        if (previous && !isArrow(previous)) {
          armed = false;
          return;
        }
        previous = action;
        repeatAt = now + 380;
        send(action, false);
      } else if (now >= repeatAt && isArrow(action)) {
        repeatAt = now + 120;
        send(action, true);
      }
    },
  };
}

/** Games need key releases as well as presses, unlike menu navigation. */
export function createGameKeys(send: (code: number, down: boolean) => void) {
  let held: number | undefined;
  return (action: PadAction | null) => {
    const code = action ? gameKeys[action] : undefined;
    if (held === code) return;
    if (held) send(held, false);
    held = code;
    if (held) send(held, true);
  };
}
