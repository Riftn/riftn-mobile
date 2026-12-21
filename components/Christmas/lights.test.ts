jest.mock('@react-native-async-storage/async-storage', () => ({}));
import { lightColor, names } from './lights';

describe('Christmas lights', () => {
  it('changes only the selected lamp in each repeating strand', () => {
    const initial = [0,0,0,0,0,0];
    const changed = [0,1,0,0,0,0];
    names.forEach((_, palette) => {
      for (let i = 0; i < 12; i++) {
        const before = lightColor(palette, i, initial, 0);
        const after = lightColor(palette, i, changed, 0);
        expect(after !== before).toBe(i % 6 === 1);
      }
    });
  });
  it('can animate without overwriting custom colours', () => {
    const offsets = [0,2,0,1,0,1];
    const first = lightColor(5, 1, offsets, 0);
    expect(lightColor(5, 1, offsets, 1)).not.toBe(first);
    expect(lightColor(5, 1, offsets, 6)).toBe(first);
  });
});
