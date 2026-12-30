import { soloEmoji } from '../solo-emoji';

describe('a message that is one emoji', () => {
  it.each(['❤️', '😂', '👍🏽', '👨‍👩‍👧', '🇳🇱', '❤️‍🔥', ' 🔥 '])('%s is shown big', (line) => {
    expect(soloEmoji(line)).toBe(line.trim());
  });
  it.each(['', '😂😂', 'ok 👍', '7', ':fire:', '🔥!'])('%s stays a normal line', (line) => {
    expect(soloEmoji(line)).toBeNull();
  });
});
