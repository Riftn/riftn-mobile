import { coverHero } from '../libs/cover-art';
import { buildEntityCover } from '../libs/entity-cover';
import { buildEventCover } from '../libs/event-cover';

describe('generated event cover', () => {
  const event = { id: 'e1', title: ' Synth meetup ', location: 'London', starts_at: '2027-01-14T19:00:00Z', creator_username: 'kai' };

  it('draws the same banner for the same event', () => {
    expect(buildEventCover(event, 'en-US')).toEqual(buildEventCover({ ...event }, 'en-US'));
    expect(buildEventCover(event, 'en-US')).toMatchObject({ title: 'Synth meetup', facts: [['where', 'London'], ['host', '@kai']] });
  });

  it('matches the banner riftn.com draws', () => {
    expect(buildEventCover({ id: 'gallery-event-1' })).toMatchObject({ background: 'bg-23', tilt: -3 });
  });

  it('leaves out links and dates it cannot read', () => {
    const cover = buildEventCover({ ...event, location: 'https://riftn.com/live', starts_at: 'soon' });
    expect(cover).toMatchObject({ facts: [['host', '@kai']], when: '', day: '' });
  });

  it('picks an object that suits the title, by word', () => {
    expect(coverHero('Friday game night', 'calendar')).toBe('gamepad');
    expect(coverHero('Rooftop photo walk', 'calendar')).toBe('camera');
    expect(coverHero('Turnuva: büyük final', 'calendar')).toBe('gamepad');
    for (const title of ['Endgame planning', 'Amazing gigantic galaxy', 'Marketing workshop', 'March plans']) expect(coverHero(title, 'calendar')).toBe('calendar');
    expect(coverHero(null, 'calendar')).toBe('calendar');
  });

  it('draws communities, shops, bounties and lives', () => {
    expect(buildEntityCover('community', { id: 'c1', title: 'Night Shooters' })).toEqual(buildEntityCover('community', { id: 'c1', title: 'Night Shooters' }));
    expect(buildEntityCover('community', { id: 'c1', title: 'Indie game makers' }).hero).toBe('gamepad');
    expect(buildEntityCover('bounty', { id: 'b1', title: 'Clip my game stream', type: 'clipping' }).hero).toBe('camera');
    expect(buildEntityCover('bounty', { id: 'b1', title: 'Build a game', type: 'contract' }).hero).toBe('suitcase');
    expect(buildEntityCover('store', { id: 's1', title: 'x', facts: [['reward', null], ['by', '@kai']] }).facts).toEqual([['by', '@kai']]);
  });
});
