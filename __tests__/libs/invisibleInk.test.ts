import normalizeColor from '@react-native/normalize-colors';
import { INVISIBLE_INK } from '../../libs/invisible-ink';

it('is fully see-through but never 0, which Android takes for "no colour"', () => {
  const rgba = normalizeColor(INVISIBLE_INK) as number;
  expect(rgba & 0xff).toBe(0);
  expect(rgba >>> 8).toBeGreaterThan(0);
  expect(normalizeColor('transparent')).toBe(0);
});
