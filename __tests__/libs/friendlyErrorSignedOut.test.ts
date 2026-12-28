import { friendlyErrorText, isNetworkFailure } from '../../libs/friendly-error';

jest.mock('../../i18n/copy', () => ({ translateCopy: (_key: string, options: { defaultValue: string }) => options.defaultValue }));

it.each(['unauthorized', 'Unauthorized', 'Unauthorised.', 'Error: Unauthorized', 'Not authenticated', 'Authentication required'])('says %s in the reader\'s words', text => {
  expect(friendlyErrorText(text)).toBe('You were signed out. Sign in again.');
});

it('leaves a sentence of the server\'s own alone', () => {
  expect(friendlyErrorText('Unauthorized to edit this post')).toBe('Unauthorized to edit this post');
});

describe('a request that ran out of time', () => {
  it('counts as a lost connection whatever language its text is in', () => {
    // supabase-js answers with the name and the text joined.
    expect(isNetworkFailure({ message: 'RequestTimeoutError: This took too long. Try again.' })).toBe(true);
    expect(isNetworkFailure({ message: 'This took too long. Try again.' })).toBe(false);
  });
});
