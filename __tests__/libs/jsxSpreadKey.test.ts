jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));

it('resolves the JSX fallback and keeps the final key, children and ref', () => {
  const { createElement } = require('dehub-jsx');
  const ref = { current: null };
  const spread = { key: 'old', ref, children: 'replaced' };
  const element = createElement('View', { ...spread, key: 'current' }, 'one', 'two');
  expect(element.key).toBe('current');
  expect(element.props.ref).toBe(ref);
  expect(element.props.children).toEqual(['one', 'two']);
  expect(createElement('View', spread).props.children).toBe('replaced');
});
