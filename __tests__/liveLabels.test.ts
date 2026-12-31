import { liveHeading, positiveCount, watchingCount } from '../lib/liveLabels';

const account = { username: '@maya', displayName: 'Maya Liu' };

it('shows the creator once for an automatic live title and keeps names out of translation', () => {
  for (const title of [undefined, ' ', 'MAYA is LIVE', 'Maya Liu', 'maya liu is live']) {
    expect(liveHeading({ title, account })).toEqual({ title: 'Maya Liu', subtitle: undefined, translate: false });
  }
  expect(liveHeading({ title: 'The park is live', account })).toEqual({
    title: 'The park is live', subtitle: 'Maya Liu', translate: true,
  });
  expect(liveHeading({ title: 'Hello' }).title).toBe('Hello');
  expect(liveHeading({}).title).toBeUndefined();
});

it('hides missing and invalid audience counts and keeps real counts', () => {
  for (const value of [0, -1, null, undefined, NaN, Infinity, 0.1]) expect(positiveCount(value)).toBeUndefined();
  expect(positiveCount(8)).toBe(8);
  expect(watchingCount()).toBeUndefined();
  expect(watchingCount({ watching: 0, here: [] })).toBeUndefined();
  expect(watchingCount({ watching: 1, here: [{ username: 'maya' }, { username: 'bo' }] })).toBe(2);
  expect(watchingCount({ watching: 25, here: [{ username: 'bo' }] })).toBe(25);
});
