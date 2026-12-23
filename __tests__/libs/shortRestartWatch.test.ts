import { noteShortClock, noteShortSeek } from "../../libs/shortRestartWatch";

const a = {}, b = {};
beforeEach(noteShortSeek);

it("reports one restart in a Short's first seconds and says what changed", () => {
  expect(noteShortClock("1", a, "x.mp4", 0, 1000)).toBeNull();
  expect(noteShortClock("1", a, "x.mp4", 0.9, 1900)).toBeNull();
  expect(noteShortClock("1", b, "x.m3u8", 0, 2200)).toEqual({
    playedTo: 0.9, sameplayer: false, samesource: false, sinceOpenMs: 1200, gapMs: 300,
  });
  noteShortClock("1", b, "x.m3u8", 0.8, 3000);
  expect(noteShortClock("1", b, "x.m3u8", 0, 3300)).toBeNull();
});

it("stays quiet for a seek, another Short and a later loop", () => {
  noteShortClock("1", a, "x", 0.9, 1000);
  noteShortSeek();
  expect(noteShortClock("1", a, "x", 0, 1100)).toBeNull();
  noteShortClock("1", a, "x", 0.9, 2000);
  expect(noteShortClock("2", a, "y", 0, 2100)).toBeNull();
  for (let t = 0; t < 20; t++) noteShortClock("2", a, "y", t, 2100 + t * 1000);
  expect(noteShortClock("2", a, "y", 0, 23_000)).toBeNull();

});

it('does not take a short clip playing again from its end for a restart', () => {
  noteShortSeek();
  const player = {};
  noteShortClock('9', player, 'a', 0, 0, 7.86);
  noteShortClock('9', player, 'a', 7.7, 7600, 7.86);
  expect(noteShortClock('9', player, 'a', 0.1, 7800, 7.86)).toBeNull();
});
