jest.mock('../../services/supabase', () => ({ supabase: {} }));
jest.mock('../../libs/logger', () => ({ createLogger: () => ({ warn: jest.fn(), info: jest.fn() }) }));
import { viewerCountryOrder } from '../../services/liveTv.service';

describe('Live TV order', () => {
  it('leads with the viewer country, then groups in their language', () => {
    expect(viewerCountryOrder(['en-GB', 'en']).slice(0, 3)).toEqual(['UK', 'News', 'USA']);
    expect(viewerCountryOrder(['it-IT'])).toEqual(['Italy']);
    expect(viewerCountryOrder(['tr'])).toEqual(['Turkey']);
    expect(viewerCountryOrder(['zh-Hans-CN'])).toEqual([]);
  });
});
