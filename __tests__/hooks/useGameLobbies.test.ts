import { hqRooms, publicLobbies, roomPlace, shownFaces } from '../../hooks/useGameLobbies';

jest.mock('../../libs/blocked-authors', () => ({ isAuthorBlocked: (address: string) => address === 'rude' }));
jest.mock('../../libs/muted-authors', () => ({ isAuthorMuted: (address: string) => address === 'loud' }));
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

it('lists each person in HQ as their own way in, all to the same floor', () => {
  const room = { code: 'ABCDEF', name: 'Open floor', open: true, host: '@kai', hostAvatar: null, hostAddress: '0xKai', players: 3, max: 16 };
  const rooms = hqRooms({ lobbies: [room, { ...room, host: '@mira', hostAddress: '0xMira' }] });
  expect(rooms.map(({ code, hqFloor }) => [code, hqFloor])).toEqual([['ABCDEF-0xkai', 'ABCDEF'], ['ABCDEF-0xmira', 'ABCDEF']]);
  expect(rooms.concat(room).map(entry => roomPlace(entry).name)).toEqual(['Riftn HQ', 'Riftn HQ', 'Chartopia']);
});

it('leaves blocked and muted people out of the faces', () => {
  const faces = ['kai', 'rude', 'loud', 'mira'].map(address => ({ address, name: address, avatar: null }));
  expect(shownFaces(faces).map(face => face.address)).toEqual(['kai', 'mira']);
  expect(shownFaces()).toEqual([]);
});
