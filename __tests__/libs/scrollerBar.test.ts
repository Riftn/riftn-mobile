jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
import { scrollerBar } from '../../libs/clockRoom';

it('is one row under an island or a notch, two rows elsewhere', () => {
  expect(scrollerBar(59)).toEqual({ oneRow: true, rowTop: 50, contentTop: -10 });
  expect(scrollerBar(47)).toMatchObject({ oneRow: true, rowTop: 38 });
  expect(scrollerBar(20)).toEqual({ oneRow: false, rowTop: 20, contentTop: 20 });
  expect(scrollerBar(0)).toEqual({ oneRow: false, rowTop: 0, contentTop: 0 });
});
