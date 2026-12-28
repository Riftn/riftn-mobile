import fs from 'fs';
import path from 'path';

const source = fs.readFileSync(path.join(__dirname, '../../components/Home/FeedCard.tsx'), 'utf8');

// Two siblings with one key: when anything above them appears or goes, React
// builds the first one again. A quoted post lost its picture for a moment
// every time Home came back.
it('gives each piece of a post its own key', () => {
  for (const piece of ['SoundtrackBadge', 'QuotedPostEmbed', 'LinkPreviewCard', 'PollCard', 'ShopBoard', 'LyricSongs']) {
    const keys = [...source.matchAll(new RegExp(`<${piece}\\s+key=\\{(.+?)\\}(?=\\s)`, 'g'))].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(key).toMatch(/^`[a-z]+-\$\{postKey\}`$/);
  }
});
