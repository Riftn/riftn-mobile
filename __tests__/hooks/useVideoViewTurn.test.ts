import { renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { readFileSync } from 'fs';
import { join } from 'path';
import { useVideoViewTurn } from '../../hooks/useVideoViewTurn';

const card = { allowed: true, owns: true, leaving: false, opening: false };

describe('the view of a clip a card shares with the viewer', () => {
  const os = Platform.OS;
  beforeEach(() => { Platform.OS = 'android'; });
  afterEach(() => { Platform.OS = os; });

  it('stays while the viewer comes in, and goes with it', () => {
    const { result, rerender } = renderHook(useVideoViewTurn, { initialProps: card });
    expect(result.current).toEqual({ up: true, round: 0 });
    rerender({ ...card, owns: false, opening: true });
    expect(result.current.up).toBe(true);
    rerender({ ...card, owns: false, opening: false });
    expect(result.current.up).toBe(false);
  });

  it('is never mounted again behind the viewer, where it would take the picture', () => {
    const { result, rerender } = renderHook(useVideoViewTurn, { initialProps: card });
    rerender({ ...card, owns: false });
    expect(result.current.up).toBe(false);
    rerender({ ...card, owns: false, leaving: true });
    expect(result.current.up).toBe(false);
    rerender({ ...card, owns: false, leaving: true, opening: true });
    expect(result.current.up).toBe(false);
    rerender(card);
    expect(result.current).toEqual({ up: true, round: 0 });
  });

  it('is not mounted for the first time on the way out', () => {
    expect(renderHook(useVideoViewTurn, { initialProps: { ...card, leaving: true } }).result.current.up).toBe(false);
    expect(renderHook(useVideoViewTurn, { initialProps: { ...card, owns: false, opening: true } }).result.current.up).toBe(false);
  });

  it('is a new one when the clip comes back to a view that lost it', () => {
    const { result, rerender } = renderHook(useVideoViewTurn, { initialProps: card });
    rerender({ ...card, owns: false, opening: true });
    rerender(card);
    expect(result.current).toEqual({ up: true, round: 1 });
  });

  it('is what the feed card draws by, and the viewer takes its picture back if it has none', () => {
    const read = (path: string) => readFileSync(join(__dirname, '../..', path), 'utf8');
    const feed = read('components/Home/FeedVideoPlayer.tsx');
    expect(feed).toContain('{viewUp && (');
    expect(feed).toContain('key={viewRound}');
    const viewer = read('screens/ShortsViewerScreen.tsx');
    expect(viewer).toMatch(/if \(!takenBack && [^{]*\{\s*takenBack = true;\s*startAt = at;\s*setSurfaceVersion/);
    expect(viewer).toContain('key={`${directSurface ? "surface" : "texture"}-${surfaceVersion}`}');
  });
});
