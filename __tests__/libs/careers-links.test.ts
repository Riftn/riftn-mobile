import { findJob, isJobPicture, jobEnd, nextJobSlug } from '../../libs/careers-links';

const barista = { id: '1', slug: 'head-barista', oldSlugs: ['barista'] };
const second = { id: '2', slug: 'barista', oldSlugs: [] };

describe('job links', () => {
  it('ends a link with the job name, and with a number when the name is taken', () => {
    expect(nextJobSlug('Head Barista (nights)', [])).toBe('head-barista-nights');
    expect(nextJobSlug('Şef garson & café', [])).toBe('sef-garson-cafe');
    expect(nextJobSlug('Head barista', [barista])).toBe('head-barista-2');
    expect(nextJobSlug('مصمم', [])).toBe('job');
  });

  it('opens a job by its link, a link it used to have, or its id', () => {
    expect(findJob([barista], 'Head-Barista')).toBe(barista);
    expect(findJob([barista], 'barista')).toBe(barista);
    expect(findJob([barista, second], 'barista')).toBe(second);
    expect(findJob([barista], '1')).toBe(barista);
    expect(findJob([barista], 'cook')).toBeUndefined();
  });

  it('still links a job the API sent without a link of its own', () => {
    expect(jobEnd({ id: 'abc' })).toBe('abc');
  });

  it('shows only pictures uploaded for a job', () => {
    expect(isJobPicture(`job-pictures/0x${'a'.repeat(40)}-9f.webp`)).toBe(true);
    expect(isJobPicture('https://evil.example/x.jpg')).toBe(false);
    expect(isJobPicture(`job-pictures/0x${'a'.repeat(40)}-9f.webp?x=../..`)).toBe(false);
  });
});
