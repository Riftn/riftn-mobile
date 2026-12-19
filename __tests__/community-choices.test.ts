import { canRespondToChoices, parseChoices, results } from '../libs/community-choices';
import { availableTimes } from '../libs/community-extras';
import { prepareDraft } from '../libs/community-tools';

const ballot = (lang: string) => {
  const draft = prepareDraft('vote', 'Red|Blue|Other', lang);
  if (!('text' in draft)) throw new Error('Expected an editable ballot');
  return draft.text;
};

describe('community reaction choices', () => {
  it('keeps choices read-only when the channel overrides the default send permission', () => {
    expect(canRespondToChoices(true, true, 'member')).toBe(false);
    expect(canRespondToChoices(false, false, 'muted')).toBe(false);
    expect(canRespondToChoices(false, true, 'viewer')).toBe(false);
    expect(canRespondToChoices(true, false, null)).toBe(false);
    expect(canRespondToChoices(true, false, '  ')).toBe(false);
    expect(canRespondToChoices(true, false, 'member')).toBe(true);
    expect(canRespondToChoices(true, false, 'admin')).toBe(true);
  });

  it('keeps counts visible when responses are disabled and switches selections with accounts', () => {
    const options = parseChoices(ballot('en'), 'en')!;
    const reactions = { '🔥': ['first'], '❤️': ['second'] };
    const props = { options, reactions, language: 'en' };
    expect(results(props).rows.map(row => row.votes)).toEqual([1, 1, 0]);
    expect(results(props).rows.every(row => !row.mine)).toBe(true);
    expect(results({ ...props, address: 'first' }).rows.map(row => row.mine)).toEqual([true, false, false]);
    expect(results({ ...props, address: 'second' }).rows.map(row => row.mine)).toEqual([false, true, false]);
  });

  it('recognizes the six supported ballot languages on a different client', () => {
    for (const language of ['en', 'fr', 'es', 'nl', 'tr', 'ar']) {
      const parsed = parseChoices(ballot(language), 'en')!;
      expect(parsed.times).toBe(false);
      expect(parsed.rows.map(row => row.label)).toEqual(['Red', 'Blue', 'Other']);
      const view = results({ options: parsed, language });
      expect([view.title, view.hint, view.summary, view.hide].every(Boolean)).toBe(true);
    }
  });

  it('does not turn ordinary, partial or quoted messages into polls', () => {
    const good = ballot('en');
    for (const text of ['', 'Red|Blue', '> ' + good, good + '\n', good.replace('Red', ''),
      good.replace('Red', 'Blue'), good.replace('🔥', '😂'), good.split('\n').slice(0, 2).join('\n'),
      good + 'x'.repeat(901), good.replace('Vote', 'Unrecognized')]) {
      expect(parseChoices(text, 'en')).toBeNull();
    }
  });

  it('counts unique respondents across options while retaining multiple selections', () => {
    const options = parseChoices(ballot('tr'), 'nl')!;
    const reactions = { '🔥': ['Alice', 'alice', 'bob'], '❤️': ['Alice', 'CAROL'], '😂': ['  '], '🎉': ['Dan'] };
    const tally = results({ options, language: 'nl', address: 'ALICE', reactions });
    expect(tally.total).toBe(3);
    expect(tally.rows.map(row => row.votes)).toEqual([2, 2, 0]);
    expect(tally.rows.map(row => row.mine)).toEqual([true, true, false]);
    expect(results({ options, language: 'nl', address: 'bob', reactions }).rows[1].mine).toBe(false);
    expect(results({ options, language: 'en', reactions: null }).total).toBe(0);
    expect(reactions['🔥']).toHaveLength(3);
  });

  it('retains numbered reaction keys while converting the times for each reader', () => {
    const times = availableTimes('2029-01-03 14:25\n2029-01-06 15:30')!;
    const options = parseChoices(times, 'fr-FR')!;
    expect(options.times).toBe(true);
    expect(options.rows.map(row => row.key)).toEqual(['1️⃣', '2️⃣']);
    const tally = results({ options, language: 'es', address: 'one', reactions: { '1️⃣': ['ONE', 'two'], '2️⃣': ['two'] } });
    expect(tally.total).toBe(2);
    expect(tally.rows.map(row => row.votes)).toEqual([2, 1]);
    expect(tally.rows[0].mine).toBe(true);
    expect(parseChoices(times.replace('2️⃣', '3️⃣'), 'fr')).toBeNull();
    expect(parseChoices('1️⃣ 2029-04-31 13:15 UTC', 'en')).toBeNull();
  });
});
