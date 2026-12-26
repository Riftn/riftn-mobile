import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { useShellCover, SHELL_HOLD_CAP_MS } from '../../navigation/useShellCover';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));

let cover: ReturnType<typeof useShellCover>;
function Probe({ built, holdMs, off }: { built: boolean; holdMs?: number; off?: boolean }) {
  cover = useShellCover(built, { holdMs, off });
  return null;
}

let tree: ReactTestRenderer;
const draw = (props: React.ComponentProps<typeof Probe>) => act(() => {
  if (tree) tree.update(<Probe {...props} />); else tree = create(<Probe {...props} />);
});

beforeEach(() => { jest.useFakeTimers(); tree = undefined as unknown as ReactTestRenderer; });
afterEach(() => { act(() => tree.unmount()); jest.useRealTimers(); });

it('tells the page whether the shell is over it', () => {
  draw({ built: false });
  expect(cover.busy.covers()).toBe(false);
  draw({ built: true });
  expect(cover.busy.covers()).toBe(true);
  act(() => { jest.advanceTimersByTime(100); });
  expect(cover.fading).toBe(true);
  act(() => cover.gone());
  expect(cover.busy.covers()).toBe(false);
});

it('waits as long as it was told to, then shows a page that is still busy', () => {
  draw({ built: false, holdMs: 400 });
  cover.busy.hold();
  draw({ built: true, holdMs: 400 });
  act(() => { jest.advanceTimersByTime(300); });
  expect(cover.hides).toBe(true);
  act(() => { jest.advanceTimersByTime(200); });
  expect(cover.dropped).toBe(true);
  expect(SHELL_HOLD_CAP_MS).toBeGreaterThan(400);
});

it('covers nothing when the route already does', () => {
  draw({ built: false, off: true });
  draw({ built: true, off: true });
  expect(cover.covered).toBe(false);
});
