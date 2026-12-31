import { createSectionPlace } from '../../libs/sectionPlace';

describe('section place', () => {
  it('counts everything as near until the page is measured', () => {
    expect(createSectionPlace().near(99_999, 500, 3, 6)).toBe(true);
  });

  it('keeps cards a set number of screens over and under the reader', () => {
    const place = createSectionPlace();
    place.set(10_000, 800);
    expect(place.near(7_000, 700, 3, 6)).toBe(true); // ends 2,300 over the reader
    expect(place.near(6_800, 700, 3, 6)).toBe(false);
    expect(place.near(15_500, 700, 3, 6)).toBe(true);
    expect(place.near(15_700, 700, 3, 6)).toBe(false);
  });

  it('speaks up once per quarter of a screen, not on every frame', () => {
    const place = createSectionPlace();
    const heard = jest.fn();
    const stop = place.subscribe(heard);
    place.set(0, 800);
    for (let y = 10; y <= 1_000; y += 10) place.set(y, 800);
    expect(heard).toHaveBeenCalledTimes(6); // the first size, then 200, 400, 600, 800, 1,000
    stop();
    place.set(5_000, 800);
    expect(heard).toHaveBeenCalledTimes(6);
  });
});
