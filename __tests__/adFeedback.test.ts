import { week, submissionError, type Inbox } from '../libs/feedback';

const sample: Inbox = {
  daily: [{ day: '2026-03-01', reaction: 'useful', responses: 2 }],
  performance: [
    { day: '2026-02-22', impressions: 90, clicks: 1, spend_usd: 10 },
    { day: '2026-02-23', impressions: 60, clicks: 4, spend_usd: 12 },
    { day: '2026-03-01', impressions: 20, clicks: 2, spend_usd: 5 },
  ],
  notes: [],
  more: false,
};

it('uses seven UTC dates, including days with no delivery', () => {
  const { totals, counts, days } = week(sample, Date.parse('2026-03-01T00:00:00Z'));
  expect(totals).toEqual([80, 6, 17, 2]);
  expect(counts.useful).toBe(2);
  expect(days[2].values).toEqual([0, 0, 0, 0]);
  expect(days[6].day).toBe('2026-03-01');
});

it('treats a repeated receipt as complete and preserves failed submissions for retry', () => {
  expect(submissionError('duplicate')).toBe('');
  expect(submissionError('sent')).toBe('');
  expect(submissionError('unavailable')).toBeTruthy();
  expect(submissionError(null)).toBeTruthy();
});
