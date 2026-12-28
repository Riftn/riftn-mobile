import { act, renderHook } from '@testing-library/react-native';
import { COVER_MS, useKeepWhileCovering } from '../../hooks/useKeepWhileCovering';

type Props = { on: boolean; post: string };
const mount = (initialProps: Props) =>
  renderHook<boolean, Props>(({ on, post }) => useKeepWhileCovering(on, post), { initialProps });

describe('a clip under a page that is opening', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('stays until the new page is in, then goes', () => {
    const { result, rerender } = mount({ on: true, post: 'a' });
    rerender({ on: false, post: 'a' });
    expect(result.current).toBe(true);
    act(() => jest.advanceTimersByTime(COVER_MS - 1));
    expect(result.current).toBe(true);
    act(() => jest.advanceTimersByTime(1));
    expect(result.current).toBe(false);
  });

  it('is never carried into another post, nor kept if it was never up', () => {
    const { result, rerender } = mount({ on: true, post: 'a' });
    rerender({ on: false, post: 'b' });
    expect(result.current).toBe(false);
    expect(mount({ on: false, post: 'a' }).result.current).toBe(false);
  });

  it('stays up when the viewer comes straight back', () => {
    const { result, rerender } = mount({ on: true, post: 'a' });
    rerender({ on: false, post: 'a' });
    act(() => jest.advanceTimersByTime(300));
    rerender({ on: true, post: 'a' });
    act(() => jest.advanceTimersByTime(COVER_MS * 2));
    expect(result.current).toBe(true);
  });
});
