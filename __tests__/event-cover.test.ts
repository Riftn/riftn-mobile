import { buildEventCover, eventHero } from '../libs/event-cover';

describe('generated event cover', () => {
  const event = { id: 'e1', title: ' Synth meetup ', location: 'London', starts_at: '2027-01-14T19:00:00Z', creator_username: 'kai' };

  it('draws the same banner for the same event', () => {
    expect(buildEventCover(event, 'en-US')).toEqual(buildEventCover({ ...event }, 'en-US'));
    expect(buildEventCover(event, 'en-US')).toMatchObject({ title: 'Synth meetup', where: 'London', host: '@kai' });
  });

  it('matches the banner riftn.com draws', () => {
    expect(buildEventCover({ id: 'gallery-event-1' })).toMatchObject({ background: 'bg-23', tilt: -3 });
  });

  it('leaves out links and dates it cannot read', () => {
    const cover = buildEventCover({ ...event, location: 'https://riftn.com/live', starts_at: 'soon' });
    expect(cover).toMatchObject({ where: '', when: '', day: '' });
  });

  it('picks an object that suits the title, by word', () => {
    expect(eventHero('Friday game night')).toBe('gamepad');
    expect(eventHero('Rooftop photo walk')).toBe('camera');
    expect(eventHero('Turnuva: büyük final')).toBe('gamepad');
    for (const title of ['Endgame planning', 'Amazing gigantic galaxy', 'Marketing workshop', 'March plans']) expect(eventHero(title)).toBe('calendar');
    expect(eventHero(null)).toBe('calendar');
  });
});
