import { ASSISTANT_ADDRESS } from '../../libs/assistant';
import { pendingBuildOptionIds } from '../../libs/build-option-replies';

const request = { id: 'build', author_wallet_address: 'Owner' };
const prompt = {
  id: 'p', feature_request_id: request.id, parent_id: null,
  wallet_address: ASSISTANT_ADDRESS.toUpperCase(),
  content: 'A) Red\nB) Blue\nC) Green\nPlease reply with A, B, or C.',
  created_at: '2026-01-01T10:00:00Z',
};
const answer = {
  ...prompt, id: 'a', parent_id: prompt.id, wallet_address: 'owner',
  content: '@assistant option b!', created_at: '2026-01-01T10:01:00Z',
};

it('distinguishes an unavailable discussion from an empty one', () => {
  expect(pendingBuildOptionIds(request, undefined)).toBeUndefined();
  expect(pendingBuildOptionIds(request, [])).toEqual([]);
});

it('matches only the answered prompt regardless of row order or nesting', () => {
  const other = { ...prompt, id: 'second', parent_id: 'p', content: 'Choose 1 or 2' };
  expect(pendingBuildOptionIds(request, [answer, other, prompt])).toEqual(['second']);
  expect(pendingBuildOptionIds(request, [other, { ...answer, parent_id: 'second', content: '2' }])).toEqual([]);
});

it('accepts only offered numeric keys in slash lists', () => {
  const numeric = { ...prompt, content: 'Reply with 1/3/5.' };
  expect(pendingBuildOptionIds(request, [numeric, { ...answer, content: '2' }])).toEqual(['p']);
  expect(pendingBuildOptionIds(request, [numeric, { ...answer, content: '3' }])).toEqual([]);
});

it('accepts a bare offered key and the automatically added mention', () => {
  for (const content of ['a', 'Option B.', '@assistant C', answer.content]) {
    expect(pendingBuildOptionIds(request, [prompt, { ...answer, content }])).toEqual([]);
  }
});

it('ignores prose, examples, ambiguous instructions and invalid lists', () => {
  for (const content of [
    'A) Red\nB) Blue', 'Can you explain?', 'They said reply with A or B.',
    'Reply with A or A', 'Choose A or 1', 'Pick A/B\nPick C/D', 'Choose a plan',
  ]) {
    expect(pendingBuildOptionIds(request, [{ ...prompt, content }])).toEqual([]);
  }
});

it('ignores other requests and impersonated prompts', () => {
  expect(pendingBuildOptionIds(request, [
    { ...prompt, feature_request_id: 'other' },
    { ...prompt, wallet_address: 'assistant' },
  ])).toEqual([]);
});

it('leaves the prompt open for unrelated, stale or ambiguous replies', () => {
  for (const change of [
    { wallet_address: 'other' }, { parent_id: null }, { parent_id: 'different' },
    { feature_request_id: 'other' }, { created_at: 'invalid' }, { created_at: prompt.created_at },
    { content: 'D' }, { content: 'A or B' }, { content: 'A question' }, { content: '' },
    { content: '@assistant thanks' }, { content: 'I disagree with option A' },
  ]) {
    expect(pendingBuildOptionIds(request, [prompt, { ...answer, ...change }])).toEqual(['p']);
  }
});

it('does not apply an old selection to a revised prompt', () => {
  const edited = { ...prompt, content: 'Pick A/B', updated_at: '2026-01-01T10:02:00Z' };
  expect(pendingBuildOptionIds(request, [edited, answer])).toEqual(['p']);
});
