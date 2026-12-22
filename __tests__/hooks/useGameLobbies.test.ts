import { publicLobbies } from '../../hooks/useGameLobbies';

jest.mock('../../libs/blocked-authors', () => ({}));
jest.mock('../../hooks/useKidsModeLock', () => ({}));
jest.mock('../../config/arcade-games', () => ({}));

it('excludes private, empty and unidentified rooms from lobby discovery', () => {
  const room = { code: 'ABCDE', name: 'Floor', open: true, host: '@kai', hostAvatar: null, hostAddress: 'kai', players: 1, max: 16 };
  expect(publicLobbies({ lobbies: [
    room, { ...room, open: false }, { ...room, hostAddress: '' },
    { ...room, code: 'BAD&CODE' }, { ...room, players: 0 }, { ...room, players: 17 },
  ] })).toEqual([room]);
  expect(publicLobbies()).toEqual([]);
});
