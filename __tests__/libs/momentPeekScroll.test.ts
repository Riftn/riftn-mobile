import { act, renderHook } from '@testing-library/react-native';
import { __resetScrollActivityForTests, LIST_QUIET_MS, setFeedScrolling } from '../../libs/scrollActivity';
import { refreshMomentPeeks, useMomentPeek } from '../../libs/moment-peek';
import { getStoryRings } from '../../services/stories.service';

jest.mock('../../services/stories.service', () => ({ getStoryRings: jest.fn() }));
jest.mock('../../store/stories.store', () => ({ storiesState: {} }));
jest.mock('valtio', () => ({ subscribe: jest.fn() }));

it('drops recycled faces and only renders the avatar whose story ring changed', async () => {
  jest.useFakeTimers();
  const getRings = getStoryRings as jest.Mock;
  getRings.mockResolvedValue({ rings: { '0xa': 'unseen' } });
  const draws = jest.fn();
  try {
    setFeedScrolling(true);
    const first = renderHook(() => useMomentPeek('0xA', 'viewer'));
    const second = renderHook(() => { draws(); return useMomentPeek('0xB', 'viewer'); });
    const gone = renderHook(() => useMomentPeek('0xC', 'viewer'));
    act(() => jest.advanceTimersByTime(1000));
    gone.unmount();
    expect(getRings).not.toHaveBeenCalled();
    setFeedScrolling(false);
    await act(async () => { jest.advanceTimersByTime(LIST_QUIET_MS); });
    expect(getRings).toHaveBeenCalledWith(['0xa', '0xb'], true);
    expect(first.result.current?.state).toBe('unseen');
    const original = first.result.current;
    expect(second.result.current).toBeNull();
    refreshMomentPeeks();
    await act(async () => { jest.advanceTimersByTime(40); });
    expect(first.result.current).toBe(original);
    getRings.mockResolvedValue({ rings: { '0xa': 'seen' } });
    refreshMomentPeeks(['0xA']);
    await act(async () => { jest.advanceTimersByTime(40); });
    expect(first.result.current?.state).toBe('seen');
    expect(draws).toHaveBeenCalledTimes(1);
    first.unmount();
    second.unmount();
  } finally {
    __resetScrollActivityForTests();
    jest.useRealTimers();
  }
});
