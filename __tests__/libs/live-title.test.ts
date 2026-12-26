import { isAutoLiveTitle } from '../../libs/live-title';

describe('isAutoLiveTitle', () => {
  it('spots the title a live gets by itself', () => {
    expect(isAutoLiveTitle('briskee is live', 'briskee')).toBe(true);
    expect(isAutoLiveTitle(' Maya Is Live ', null, '@maya')).toBe(true);
    expect(isAutoLiveTitle('maya', 'maya')).toBe(true);
    expect(isAutoLiveTitle('')).toBe(true);
  });
  it('keeps a title someone wrote', () => {
    expect(isAutoLiveTitle('Sunday set', 'briskee')).toBe(false);
    expect(isAutoLiveTitle('The band is live', 'briskee')).toBe(false);
  });
});
