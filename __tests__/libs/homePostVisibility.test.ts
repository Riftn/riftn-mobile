import { confirmedHomePreference, homeMatureConfirmed, homePostVisible } from '../../libs/homePostVisibility';

const mature = { contentRating: 'mature' };

it('rechecks cached rows and previews without changing the source page', () => {
  const ordinary = [{}, { contentRating: 'safe' }, { contentRating: 'general' }];
  const page = [...ordinary, mature, { stream: mature }, { quotedPost: mature }];
  expect(page.filter(row => homePostVisible(row, false))).toEqual(ordinary);
  expect(page.filter(row => homePostVisible(row, true))).toEqual(page);
  expect(page.filter(row => homePostVisible(row, false))).toEqual(ordinary);
  expect(homePostVisible({ quotedPost: mature, quoteRevoked: true }, false)).toBe(true);
});

it.each(['blocked', 'pending', 'unknown'])('never admits %s through mature opt-in', contentRating => {
  expect(homePostVisible({ contentRating }, true)).toBe(false);
  expect(homePostVisible({ quotedPost: { contentRating } }, true)).toBe(false);
});

it('requires confirmation again after restoring a cached account', () => {
  const user = { [homeMatureConfirmed]: true, showMatureContent: true };
  expect(confirmedHomePreference(null)).toBe(false);
  expect(confirmedHomePreference({ ...user })).toBe(true);
  expect(confirmedHomePreference(JSON.parse(JSON.stringify(user)))).toBe(false);
  expect(confirmedHomePreference({ ...user, showMatureContent: false })).toBe(false);
  expect(confirmedHomePreference({ ...user, [homeMatureConfirmed]: false })).toBe(false);
});
