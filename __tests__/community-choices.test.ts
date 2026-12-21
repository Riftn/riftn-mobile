import { canRespondToChoices, choiceClears, moveChoice, parseChoices, results, singleBallot } from '../libs/community-choices';
import { availableTimes } from '../libs/community-extras';
import { prepareDraft } from '../libs/community-tools';

const ballot = (lang: string) => {
  const draft = prepareDraft('vote', 'Red|Blue|Other', lang);
  if (!('text' in draft)) throw new Error('Expected an editable ballot');
  return draft.text;
};

describe('community reaction choices', () => {
  it('creates one-pick ballots readable across all six languages', () => {
    for (const language of ['en', 'fr', 'es', 'nl', 'tr', 'ar']) {
      const text = singleBallot('Blue|Green|Blue', language)!;
      const options = parseChoices(text, 'es')!;
      expect(options.single).toBe(true);
      expect(options.rows.map(row => row.label)).toEqual(['Blue', 'Green']);
      expect(results({ options, language }).title).toBeTruthy();
      const games = singleBallot('A, B, C\nb،c،d', language, true)!;
      expect(parseChoices(games, 'fr')?.rows.map(row => row.label)).toEqual(['B', 'C']);
    }
  });

  it('never sends individual libraries, ambiguous lists or oversized ballots', () => {
    for (const list of ['A,B', 'A,B\nC,D', 'A,B\nB,C', 'a,b,c,d,e,f,g\na,b,c,d,e,f,g']) {
      expect(singleBallot(list, 'en', true)).toBeNull();
    }
    expect(singleBallot('a|a', 'en')).toBeNull();
    expect(singleBallot('a|' + 'b'.repeat(899), 'en')).toBeNull();
    expect(singleBallot('a|b|c|d|e|f|g', 'en')).toBeNull();
  });

  it('moves a vote without changing other people or unrelated reactions', () => {
    const text = singleBallot('A|B|C', 'en')!;
    const original = { '🔥': ['Alice', 'Bob'], '❤️': ['ALICE'], '🙌': ['Alice'], '🎉': ['Alice'] };
    const next = moveChoice(original, text, '😂', 'alice');
    expect(next).toEqual({ '🔥': ['Bob'], '🙌': ['Alice'], '🎉': ['Alice'] });
    expect(original['❤️']).toEqual(['ALICE']);
    expect(moveChoice(original, text, '🎉', 'alice')).toBe(original);
    expect(moveChoice(original, ballot('en'), '😂', 'alice')).toBe(original);
    expect(moveChoice(original, 'ordinary message', '🔥', 'alice')).toBe(original);
  });

  it('does not count conflicting legacy votes until the member clears the extra marks', () => {
    const options = parseChoices(singleBallot('A|B', 'en')!, 'en')!;
    const reactions = { '🔥': ['one', 'ONE', 'two'], '❤️': ['TWO', 'three'] };
    const tally = results({ options, language: 'en', address: 'two', reactions });
    expect(tally.rows.map(row => row.votes)).toEqual([1, 1]);
    expect(tally.rows.every(row => row.mine)).toBe(true);
    expect(tally.total).toBe(2);
  });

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

describe('single-choice server moves', () => {
  it('lists the other options only for a single-choice ballot', () => {
    const single = singleBallot('Red|Blue|Green', 'en')!;
    expect(choiceClears(single, '🔥')).toEqual(['❤️', '😂']);
    expect(choiceClears(single, '🎉')).toEqual([]);
    expect(choiceClears('plain text', '🔥')).toEqual([]);
  });
});
