import { friendlyErrorText } from '../../libs/friendly-error';

jest.mock('../../i18n/copy', () => ({ translateCopy: (_key: string, options: { defaultValue: string }) => options.defaultValue }));

it.each(['unauthorized', 'Unauthorized', 'Unauthorised.', 'Error: Unauthorized', 'Not authenticated', 'Authentication required'])('says %s in the reader\'s words', text => {
  expect(friendlyErrorText(text)).toBe('You were signed out. Sign in again.');
});

it('leaves a sentence of the server\'s own alone', () => {
  expect(friendlyErrorText('Unauthorized to edit this post')).toBe('Unauthorized to edit this post');
});
