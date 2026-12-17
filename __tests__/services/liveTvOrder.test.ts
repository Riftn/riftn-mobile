jest.mock('../../services/supabase', () => ({ supabase: {} }));
jest.mock('../../libs/logger', () => ({ createLogger: () => ({ warn: jest.fn(), info: jest.fn() }) }));
import { channelThemes, isThemeGroup, themeFilterId, themeOfFilter, viewerCountryOrder } from '../../services/liveTv.service';

describe('Live TV order', () => {
  it('leads with the viewer country, then groups in their language', () => {
    expect(viewerCountryOrder(['en-GB', 'en']).slice(0, 3)).toEqual(['UK', 'News', 'USA']);
    expect(viewerCountryOrder(['it-IT'])).toEqual(['Italy']);
    expect(viewerCountryOrder(['tr'])).toEqual(['Turkey']);
    expect(viewerCountryOrder(['zh-Hans-CN'])).toEqual([]);
  });
});

describe('Live TV themes', () => {
  it('maps group tags onto single themes, and a channel counts under each', () => {
    expect(isThemeGroup('Animation;Kids;Religious')).toBe(true);
    expect(isThemeGroup('News (AR)')).toBe(true);
    expect(isThemeGroup('Italy')).toBe(false);
    expect([...channelThemes({ country: 'Animation;Kids;Religious', genre: null })].sort()).toEqual(['kids', 'religious']);
    expect([...channelThemes({ country: 'Documentaries (EN);Weather', genre: 'movies' })].sort()).toEqual(['education', 'movies', 'news']);
    expect([...channelThemes({ country: 'Italy', genre: 'sports' })]).toEqual(['sports']);
    expect([...channelThemes({ country: 'Italy', genre: null })]).toEqual([]);
  });

  it('keeps the Movies and Sports filter ids and names the rest @theme:', () => {
    expect(themeFilterId('movies')).toBe('@movies');
    expect(themeFilterId('sports')).toBe('@sports');
    expect(themeFilterId('kids')).toBe('@theme:kids');
    expect(themeOfFilter('@movies')).toBe('movies');
    expect(themeOfFilter('@theme:news')).toBe('news');
    expect(themeOfFilter('@theme:nope')).toBeNull();
    expect(themeOfFilter('Music;Religious')).toBeNull();
  });
});
