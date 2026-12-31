import { createGameKeys, createPadReader } from '../lib/gamepad';

it('releases game keys when direction changes and ignores media buttons', () => {
  const send = jest.fn();
  const update = createGameKeys(send);
  update('left');
  update('left');
  update('up');
  update(null);
  update('playPause');
  update('select');
  update(null);
  expect(send.mock.calls).toEqual([
    [37, true], [37, false], [38, true], [38, false], [13, true], [13, false],
  ]);
});

it('waits for neutral on entry and after a game or the Guide closes', () => {
  const send = jest.fn();
  const reader = createPadReader(send);
  reader.update('select', 0);
  reader.update(null, 10);
  reader.update('select', 20);
  reader.update('select', 1000);
  reader.update('back', 1100);
  reader.update(null, 1200);
  reader.reset();
  reader.update('back', 1300);
  reader.update(null, 1400);
  reader.update('back', 1500);
  reader.update('back', 2500);
  expect(send.mock.calls).toEqual([['select', false], ['back', false]]);
});

it('repeats only movement, without a burst after a dropped frame', () => {
  const send = jest.fn();
  const reader = createPadReader(send);
  reader.update(null, 0);
  [10, 125, 389, 390, 400, 510, 2000, 2001].forEach((time) => reader.update('left', time));
  reader.update('down', 2010);
  expect(send.mock.calls).toEqual([
    ['left', false], ['left', true], ['left', true], ['left', true], ['down', false],
  ]);
});
