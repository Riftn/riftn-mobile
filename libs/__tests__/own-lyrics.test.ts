import { ownLineAt, ownLyricLines } from '../own-lyrics';

const heard = [
  { start: 10, end: 14, text: 'Lights go low along the river' },
  { start: 14, end: 18, text: "I keep walkin' don't look back" },
  { start: 30, end: 34, text: 'Every road will bend to mourning' },
];
const typed = "[Verse]\nLights go low along the river\nI keep walking, don't look back\n\nHold the night a little longer\nEvery road will bend to morning";

describe('own lyrics', () => {
  it('starts each typed line where it is heard', () => {
    const lines = ownLyricLines(typed, heard);
    expect(lines.map((l) => l.text)).toEqual(typed.split('\n'));
    expect(lines[0].start).toBeNull();
    expect(lines[1].start).toBeCloseTo(10, 0);
    expect(lines[2].start).toBeCloseTo(14, 0);
    expect(lines[4].start!).toBeGreaterThan(14);
    expect(lines[4].start!).toBeLessThan(30);
    expect(lines[5].start).toBeCloseTo(30, 0);
    expect(lines[ownLineAt(lines, 15)].text).toContain('walking');
    expect(ownLineAt(lines, 2)).toBe(-1);
  });

  it('does not guess when the words do not match the song', () => {
    const lines = ownLyricLines('Something else entirely\nNothing like it', heard);
    expect(lines.every((l) => l.start === null)).toBe(true);
    expect(ownLineAt(lines, 20)).toBe(-1);
    expect(ownLyricLines(typed, null).every((l) => l.start === null)).toBe(true);
  });

  it('takes the times of a pasted lyric file and hides the stamps', () => {
    const lines = ownLyricLines('[ar:Glo]\n[00:12.50]One\n[01:02.00][00:20]Two', null);
    expect(lines).toEqual([{ text: 'One', start: 12.5 }, { text: 'Two', start: 20 }, { text: 'Two', start: 62 }]);
  });

  it('handles scripts without latin letters', () => {
    const lines = ownLyricLines('أغنية جميلة\nفي الليل', [{ start: 5, end: 9, text: 'أغنية جميلة في الليل' }]);
    expect(lines[0].start).toBeCloseTo(5, 0);
    expect(lines[1].start!).toBeGreaterThan(5);
  });
});
