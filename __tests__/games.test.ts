import { gameMessage, gameUrl, getGames } from '../services/games.service';
import env from '../config/env';

it('reads the page around the game, from a frame or a web view', () => {
  expect(gameMessage({ riftnTv: 'exit' })).toBe('exit');
  expect(gameMessage('{"riftnTv":"ready"}')).toBe('ready');
  expect(gameMessage('not json')).toBeNull();
  expect(gameMessage({ source: 'tv-play', type: 'exit' })).toBeNull();
  expect(gameMessage(null)).toBeNull();
});

it('lists the games from riftn.com with their pictures', async () => {
  const game = { slug: 'faultline', title: 'Faultline', line: 'Drop crystals.', art: '/arcade/faultline.w640.webp' };
  const fetched = jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ games: [game] }) } as Response);
  expect(await getGames()).toEqual([{ ...game, art: `${env.APP_ORIGIN}${game.art}` }]);
  fetched.mockResolvedValue({ ok: false, status: 503 } as Response);
  await expect(getGames()).rejects.toThrow('503');
  fetched.mockRestore();
});

it('opens a game for the app', () => {
  expect(gameUrl('tide-crown')).toBe(`${env.APP_ORIGIN}/tv-play/?app=1&game=tide-crown`);
});
