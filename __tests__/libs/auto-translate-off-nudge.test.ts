import { noteAutoOriginalTap, resetAutoOriginalStreak, setAutoTranslateEnabled } from '../../libs/auto-translate-setting';
import { storage } from '../../libs/storage';

describe('auto-translate off nudge', () => {
  beforeEach(() => {
    storage.clearAll();
    setAutoTranslateEnabled(true);
    resetAutoOriginalStreak();
  });

  it('offers the switch on the second post in a row', () => {
    expect(noteAutoOriginalTap(1_000_000)).toBe(false);
    expect(noteAutoOriginalTap(1_005_000)).toBe(true);
  });

  it('counts a title and body reverting together as one tap', () => {
    expect(noteAutoOriginalTap(2_000_000)).toBe(false);
    expect(noteAutoOriginalTap(2_000_100)).toBe(false);
  });

  it('a manual Translate breaks the streak', () => {
    noteAutoOriginalTap(3_000_000);
    resetAutoOriginalStreak();
    expect(noteAutoOriginalTap(3_005_000)).toBe(false);
  });

  it('shows at most once a day', () => {
    noteAutoOriginalTap(4_000_000);
    expect(noteAutoOriginalTap(4_005_000)).toBe(true);
    noteAutoOriginalTap(4_010_000);
    expect(noteAutoOriginalTap(4_015_000)).toBe(false);
  });

  it('stays quiet when auto-translate is off', () => {
    setAutoTranslateEnabled(false);
    noteAutoOriginalTap(5_000_000);
    expect(noteAutoOriginalTap(5_005_000)).toBe(false);
  });
});
