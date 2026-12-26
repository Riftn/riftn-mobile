import { skeletonFill } from '../../libs/skeleton-fill';

const alpha = (fill: string) => Number(fill.match(/,([\d.]+)\)$/)?.[1]);
const dark = { isLight: false, isMinimal: false };

describe('placeholder wash', () => {
  it('is stronger over a live wallpaper than on a plain dark page', () => {
    const winter = { ...dark, skin: {}, accent: [120, 180, 255] };
    expect(skeletonFill(winter)).toBe('rgba(120,180,255,0.26)');
    expect(alpha(skeletonFill(winter))).toBeGreaterThan(alpha(skeletonFill(dark)));
    expect(alpha(skeletonFill(winter, 'panel'))).toBeGreaterThan(alpha(skeletonFill(dark, 'panel')));
  });

  it('turns white when the theme colour is set to Black, which draws no shape at all', () => {
    expect(skeletonFill({ ...dark, skin: {}, accent: [40, 40, 46] })).toBe(skeletonFill(dark));
  });

  it('is a grey the System Light colour pass never touches, so it shows behind pictures too', () => {
    const { toneColor } = require('../../libs/jsx/tone');
    const fill = skeletonFill({ isLight: true, isMinimal: false, skin: {}, accent: [1, 2, 3] });
    expect(fill).toBe('hsla(0,0%,50%,0.34)');
    expect(toneColor(fill, true)).toBe(fill);
  });
});
