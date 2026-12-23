/** Shared rules and words for the Careers screens, the same as web's src/lib/careers.ts. */
import type { TFunction } from 'i18next';
import { isJobPicture } from './careers-links';
import { cdnImage } from './cdnImage';
import type { Employment, JobDraft, Workplace } from '../services/careers.service';

export const EMPTY_JOB: JobDraft = {
  title: '', location: '', workplace: 'remote', employment: 'full_time', salary: '', description: '', riftnInterview: true, imageUrl: '',
};

/** The first thing to fix, or null when the job can go up. The API checks the same. */
export function jobProblem(job: JobDraft): 'title' | 'location' | 'description' | null {
  if (job.title.trim().length < 3) return 'title';
  if (job.workplace !== 'remote' && !job.location.trim()) return 'location';
  if (job.description.trim().length < 30) return 'description';
  return null;
}

export const workplaceLabel = (t: TFunction, value: Workplace): string => ({
  remote: t('careers.remote', 'Remote'),
  hybrid: t('careers.hybrid', 'Hybrid'),
  onsite: t('careers.onsite', 'On site'),
}[value]);

export const employmentLabel = (t: TFunction, value: Employment): string => ({
  full_time: t('careers.fullTime', 'Full time'),
  part_time: t('careers.partTime', 'Part time'),
  contract: t('careers.contract', 'Contract'),
  internship: t('careers.internship', 'Internship'),
}[value]);

const CDN = 'https://dehubcdn.ams3.cdn.digitaloceanspaces.com/';
/** A job's picture, or null when it has none. */
export const jobPictureUrl = (key: string | undefined, width: number): string | null =>
  isJobPicture(key) ? cdnImage(`${CDN}${key}`, { width }) : null;

/** "London · Hybrid · Part time": where first, and never "Remote · Remote". */
export function jobFacts(t: TFunction, job: Pick<JobDraft, 'location' | 'workplace' | 'employment' | 'salary'>): string {
  return [job.location, workplaceLabel(t, job.workplace), employmentLabel(t, job.employment), job.salary]
    .map((part) => part.trim())
    .filter((part, index, all) => part && all.findIndex((other) => other.toLowerCase() === part.toLowerCase()) === index)
    .join(' · ');
}

/** What went wrong, in words the person can act on. */
export function careersError(t: TFunction, error: unknown): string {
  switch ((error as { code?: string } | null)?.code) {
    case 'INVALID_EMAIL': return t('careers.errEmail', 'Enter a valid email address.');
    case 'NOT_WORK_EMAIL': return t('careers.errWorkEmail', "Use an email on your company's own domain. Gmail and other free emails can't post jobs.");
    case 'RESEND_COOLDOWN': return t('careers.errCooldown', 'A code was just sent. Wait a minute to get another.');
    case 'RATE_LIMITED': return t('careers.errLimit', "You've reached today's limit. Try again tomorrow.");
    case 'SEND_FAILED':
    case 'EMAIL_OFF': return t('careers.errSend', "We couldn't send the code. Try again in a minute.");
    case 'WRONG_CODE': return t('careers.errCode', "That code isn't right.");
    case 'CODE_EXPIRED':
    case 'TOO_MANY_ATTEMPTS': return t('careers.errExpired', 'That code no longer works. Get a new one.');
    case 'INVALID_NAME': return t('careers.errName', "Enter your company's name.");
    case 'HAS_COMPANY': return t('careers.errHasCompany', 'This account already posts for another company.');
    case 'TOO_MANY_JOBS': return t('careers.errTooMany', 'You have the most open jobs allowed. Close one first.');
    case 'ALREADY_APPLIED': return t('careers.errApplied', 'You already applied for this job.');
    case 'BAD_PICTURE': return t('careers.errPicture', 'That picture could not be used. Try another one.');
    case 'JOB_CLOSED': return t('careers.errClosed', 'This job is closed.');
    case 'OWN_JOB': return t('careers.errOwn', "This is your own company's job.");
    default: return t('careers.errGeneric', 'Something went wrong. Please try again.');
  }
}
