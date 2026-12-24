import type { TFunction } from 'i18next';
import { EMPTY_JOB, careersError, jobFacts, jobProblem } from '../../libs/careers';

const t = ((_key: string, fallback: string) => fallback) as unknown as TFunction;

describe('careers', () => {
  it('says what to fix before a job goes up', () => {
    const job = { ...EMPTY_JOB, title: 'Video editor', description: 'Cut two videos a week with our team in London.' };
    expect(jobProblem(job)).toBeNull();
    expect(jobProblem({ ...job, title: '  ' })).toBe('title');
    expect(jobProblem({ ...job, workplace: 'onsite' })).toBe('location');
    expect(jobProblem({ ...job, description: 'soon' })).toBe('description');
  });

  it('never repeats itself in the facts line', () => {
    expect(jobFacts(t, { location: 'Remote', workplace: 'remote', employment: 'contract', salary: '' })).toBe('Remote · Contract');
    expect(jobFacts(t, { location: 'London', workplace: 'hybrid', employment: 'part_time', salary: '£30k' })).toBe('London · Hybrid · Part time · £30k');
  });

  it('turns a refusal into words', () => {
    expect(careersError(t, { code: 'NOT_WORK_EMAIL' })).toContain('own domain');
    expect(careersError(t, new Error('boom'))).toBe('Something went wrong. Please try again.');
  });
});
