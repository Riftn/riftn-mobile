import { asHeading } from '../../libs/heading';

it('takes the full stop off a single line, in every script', () => {
  expect(asHeading('No coins yet.')).toBe('No coins yet');
  expect(asHeading('まだありません。')).toBe('まだありません');
  expect(asHeading('अभी कुछ नहीं।')).toBe('अभी कुछ नहीं');
  expect(asHeading('No .eth names yet.')).toBe('No .eth names yet');
});

it('leaves everything else as it was written', () => {
  for (const text of ['No coins yet', 'Nothing here. Try another word.', 'Loading…', 'Loading...', 'Lost your way?', 'ありません。検索してください。', '']) {
    expect(asHeading(text)).toBe(text);
  }
});
