import { parsePolicy, policySections } from '../lib/policy';

const page = `<main><article><h1>Privacy Policy</h1><p>We keep <strong>little</strong> &amp; sell none.</p>
<h2>What we collect</h2><ul><li>Your account</li><li>It&#39;s yours</li></ul><p> </p></article><p>Footer</p></main>`;

test('reads the article and nothing around it', () => {
  expect(parsePolicy(page)).toEqual([
    { kind: 'title', text: 'Privacy Policy' },
    { kind: 'text', text: 'We keep little & sell none.' },
    { kind: 'heading', text: 'What we collect' },
    { kind: 'item', text: 'Your account' },
    { kind: 'item', text: "It's yours" },
  ]);
  expect(parsePolicy('<p>Not found</p>')).toEqual([]);
});

test('starts a section at each heading and splits a long one, losing nothing', () => {
  expect(policySections(parsePolicy(page)).map((section) => section.length)).toEqual([2, 3]);
  const long = Array.from({ length: 5 }, () => ({ kind: 'item' as const, text: 'x'.repeat(300) }));
  const sections = policySections(long);
  expect(sections.length).toBe(3);
  expect(sections.flat()).toEqual(long);
});
