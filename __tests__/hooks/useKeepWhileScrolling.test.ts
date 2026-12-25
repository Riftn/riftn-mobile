import { act, renderHook } from '@testing-library/react-native';
import { useKeepWhileScrolling } from '../../hooks/useKeepWhileScrolling';
import { __resetScrollActivityForTests, setFeedScrolling } from '../../libs/scrollActivity';

type Props = { on: boolean; post: string };
const mount = (props: Props, enabled = true) =>
  renderHook<boolean, Props>(({ on, post }) => useKeepWhileScrolling(on, post, enabled), { initialProps: props });

describe('taking a video down', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetScrollActivityForTests();
  });
  afterEach(() => {
    __resetScrollActivityForTests();
    jest.useRealTimers();
  });

  it('waits for the feed to rest when the clip leaves mid-scroll', () => {
    const { result, rerender } = mount({ on: true, post: 'a' });
    act(() => setFeedScrolling(true));
    rerender({ on: false, post: 'a' });
    act(() => jest.advanceTimersByTime(3000));
    expect(result.current).toBe(true);
    act(() => setFeedScrolling(false));
    act(() => jest.advanceTimersByTime(1000));
    expect(result.current).toBe(false);
  });

  it('is immediate at rest', () => {
    const { result, rerender } = mount({ on: true, post: 'a' });
    rerender({ on: false, post: 'a' });
    expect(result.current).toBe(false);
  });

  it('never carries a clip into the next post of the same row', () => {
    const { result, rerender } = mount({ on: true, post: 'a' });
    act(() => setFeedScrolling(true));
    rerender({ on: false, post: 'b' });
    expect(result.current).toBe(false);
  });

  it('keeps nothing that was never up, and nothing where it is off', () => {
    act(() => setFeedScrolling(true));
    expect(mount({ on: false, post: 'a' }).result.current).toBe(false);
    const off = mount({ on: true, post: 'a' }, false);
    off.rerender({ on: false, post: 'a' });
    expect(off.result.current).toBe(false);
  });

  it('holds through a second flick that starts before the feed has rested', () => {
    const { result, rerender } = mount({ on: true, post: 'a' });
    act(() => setFeedScrolling(true));
    rerender({ on: false, post: 'a' });
    act(() => setFeedScrolling(false));
    act(() => jest.advanceTimersByTime(60));
    act(() => setFeedScrolling(true));
    act(() => jest.advanceTimersByTime(1000));
    act(() => setFeedScrolling(false));
    act(() => jest.advanceTimersByTime(1000));
    expect(result.current).toBe(false);
  });
});
