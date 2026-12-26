import { shelfTv } from '../../libs/shelf-tv';

it('shows the channel most people watch, and never a made-up number', () => {
  const radio = { id: 'ch-iufa3x', name: 'Botflix Radioo', streamUrl: 'https://x/radioo.m3u8' };
  expect(shelfTv({ ...radio, watching: 5 })).toEqual({ ...radio, watching: 5 });
  expect(shelfTv({ ...radio, watching: 0 }).watching).toBeNull();
  expect(shelfTv(undefined)).toMatchObject({ name: 'Botflix TV', watching: null });
  expect(shelfTv({ id: 'half' })).toMatchObject({ name: 'Botflix TV', watching: null });
});
