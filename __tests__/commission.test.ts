import { filterCases, reportInput, reportOptions, type Case } from '../libs/use-commission';
import { commissionCopy } from '../libs/commission-copy';

const example: Case = {
  id: 'a', name: 'Example shop', aliases: 'Blue storefront', summary: 'A report about a missing delivery.',
  category: 'marketplace', first: '2026-03-01', latest: '2026-03-03', reports: 7,
};

describe('Arcade case board', () => {
  it('uses a credential-free request for evidence and status receipts', () => {
    const options = reportOptions({ receipt: 'receipt' });
    expect(options.credentials).toBe('omit');
    expect(options.referrerPolicy).toBe('no-referrer');
    expect(options.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('omits contact unless the reporter opts in, even with a stale value', () => {
    const draft = { subject: 'Demo store', category: 'other' as const, details: 'Description of the incident',
      evidence: 'Example receipt', target: '', correction: false, anonymous: true, contact: '@private' };
    for (const correction of [true, false]) {
      const input = reportInput({ ...draft, correction }, 'receipt');
      expect(input).not.toHaveProperty('contact');
      expect(input).not.toHaveProperty('shareContact');
    }
    expect(reportInput({ ...draft, anonymous: false }, 'receipt')).toMatchObject({ contact: '@private', shareContact: true });
  });

  it('keeps global rank across aliases, filters and recent order', () => {
    const list = [example, { ...example, id: 'b', aliases: 'Amber', latest: '2026-03-08', reports: 2 }];
    expect(filterCases(list, ' AMBER ', false).map(row => row.rank)).toEqual([2]);
    expect(filterCases(list, '', true).map(row => row.rank)).toEqual([2, 1]);
    expect(filterCases(list, 'missing delivery', false)).toHaveLength(2);
    expect(filterCases(list, 'not found', false)).toEqual([]);
    expect(list[0].id).toBe('a');
  });

  it('has a label for each step in every priority language', () => {
    for (const locale of ['en', 'fr', 'nl', 'es', 'tr', 'ar']) {
      expect(Object.values(commissionCopy(locale)).every(Boolean)).toBe(true);
    }
    expect(commissionCopy('tr-TR').board).toBe('Vakalar');
  });
});
