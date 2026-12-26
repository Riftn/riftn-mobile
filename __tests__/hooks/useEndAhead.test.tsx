import { useRef } from 'react';
import { renderHook } from '@testing-library/react-native';
import { useEndAhead } from '../../hooks/useEndAhead';
import { PAGE_LEAD } from '../../libs/pageLead';

const SCREEN = 800;
const scrolled = (at: number, length: number) => ({
  nativeEvent: { contentOffset: { x: 0, y: at }, layoutMeasurement: { width: 400, height: SCREEN }, contentSize: { width: 400, height: length } },
}) as never;

const list = (ask: () => void) => renderHook(({ busy }: { busy: boolean }) => {
  const more = useRef<(() => unknown) | undefined>(undefined);
  more.current = busy ? undefined : ask;
  return useEndAhead(more);
}, { initialProps: { busy: false } });

it('asks while the end is still screens away, once until the list has drawn again', () => {
  const ask = jest.fn();
  const { result, rerender } = list(ask);
  const length = SCREEN * (PAGE_LEAD + 3);
  result.current.onScroll(scrolled(SCREEN, length));
  expect(ask).not.toHaveBeenCalled();
  result.current.onScroll(scrolled(SCREEN * 2, length));
  result.current.onScroll(scrolled(SCREEN * 2 + 90, length));
  expect(ask).toHaveBeenCalledTimes(1);

  rerender({ busy: true });
  result.current.onScroll(scrolled(SCREEN * 3, length));
  expect(ask).toHaveBeenCalledTimes(1);

  rerender({ busy: false });
  result.current.onContentSizeChange(400, length * 2);
  expect(ask).toHaveBeenCalledTimes(1);
});

it('asks again without a scroll when the page that landed was short', () => {
  const ask = jest.fn();
  const { result, rerender } = list(ask);
  result.current.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 400, height: SCREEN } } } as never);
  result.current.onContentSizeChange(400, SCREEN);
  expect(ask).toHaveBeenCalledTimes(1);
  rerender({ busy: false });
  result.current.onContentSizeChange(400, SCREEN * 2);
  expect(ask).toHaveBeenCalledTimes(2);
});

it('measures sideways lists by their width', () => {
  const ask = jest.fn();
  const { result } = renderHook(() => useEndAhead(useRef<(() => unknown) | undefined>(ask), true));
  result.current.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 170 } } } as never);
  result.current.onContentSizeChange(400 * (PAGE_LEAD + 2), 170);
  expect(ask).not.toHaveBeenCalled();
  result.current.onContentSizeChange(400 * PAGE_LEAD, 170);
  expect(ask).toHaveBeenCalledTimes(1);
});
