jest.mock('../../libs/logger', () => ({ createLogger: () => ({ warn: jest.fn(), info: jest.fn() }) }));
jest.mock('../../services/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: [] }) }) }) }) },
}));

import { getTVChannelsByCountry } from '../../services/liveTv.service';

it('leaves the next stream with its own channel when an entry has no URL', async () => {
  const playlist = [
    '#EXTM3U',
    '#EXTINF:-1,Missing',
    '  #EXTINF:-1,Actual',
    'https://example.invalid/actual.m3u8',
    '#EXTINF:-1,Second',
    '#EXTVLCOPT:network-caching=1000',
    'https://example.invalid/second.m3u8',
  ].join('\r\n');
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: true, text: async () => playlist,
  } as Response);
  try {
    const channels = await getTVChannelsByCountry('Other');
    expect(channels.map(({ name, streamUrl }) => [name, streamUrl])).toEqual([
      ['Actual', 'https://example.invalid/actual.m3u8'],
      ['Second', 'https://example.invalid/second.m3u8'],
    ]);
  } finally {
    fetchMock.mockRestore();
  }
});
