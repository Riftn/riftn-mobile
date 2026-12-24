import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readSantaEvent, santaDashUrl } from '../../libs/santaDash';

describe('Santa Dash in Winter', () => {
  it('offers the game in Appearance only when Winter is selected', () => {
    const source = readFileSync(resolve(__dirname, '../../components/Settings/AppearancePanel.tsx'), 'utf8');
    expect(source).toContain("themeChoice === 'winter' && <SantaDash />");
    expect(santaDashUrl).toBe('https://riftn.com/arcade/santa-dash?native=1');
  });

  it('handles start and exit separately from submitted scores', () => {
    for (const type of ['santa:ready', 'santa:exit']) {
      expect(readSantaEvent(santaDashUrl, JSON.stringify({ type, score: 5 }))).toEqual({ type });
    }
    const event = { type: 'santa:score', score: 12 };
    expect(readSantaEvent(santaDashUrl, JSON.stringify({ ...event, username: 'someone' }))).toEqual(event);
  });

  it('rejects messages from other pages, unrelated events and invalid gift counts', () => {
    const score = (value: unknown) => JSON.stringify({ type: 'santa:score', score: value });
    for (const url of ['https://riftn.com/', santaDashUrl + '#elsewhere', 'https://example.org/arcade/santa-dash?native=1']) {
      expect(readSantaEvent(url, score(5))).toBeNull();
    }
    for (const value of [0, -2, 3.5, 1_000_001, '4', null, true, {}]) {
      expect(readSantaEvent(santaDashUrl, score(value))).toBeNull();
    }
    for (const bad of ['bad', 'null', '{}', '{"type":"pause"}', ' '.repeat(200) + score(5)]) {
      expect(readSantaEvent(santaDashUrl, bad)).toBeNull();
    }
  });
});
