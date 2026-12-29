import { isTalk, isTownHall } from '../../libs/music-talks';

describe('talks and songs', () => {
  it('keeps songs with the songs, whatever else they are filed under', () => {
    expect(isTalk({ category: ['music', 'gospel', 'inspiration'], name: 'Trust God' })).toBe(false);
    expect(isTalk({ category: ['general', 'relaxingmusic', 'mindfulness'], name: 'Healing' })).toBe(false);
    expect(isTalk({ category: ['general', 'politics', 'satire'], name: 'A music track test.' })).toBe(false);
    expect(isTalk({ category: ['general'], name: 'hi' })).toBe(false);
    expect(isTalk({})).toBe(false);
  });
  it('knows a podcast and people talking about something', () => {
    expect(isTalk({ category: 'Podcast', name: 'Music makers, episode 4' })).toBe(true);
    expect(isTalk({ category: ['general'], name: 'My podcast, episode 2' })).toBe(true);
    expect(isTalk({ category: ['general', 'news', 'politics'], name: '' })).toBe(true);
  });
  it('knows a town hall by its title', () => {
    expect(isTownHall('Town Hall & AMA')).toBe(true);
    expect(isTownHall('Riftn townhall, December')).toBe(true);
    expect(isTownHall('Neutralis - Live Music')).toBe(false);
  });
});
