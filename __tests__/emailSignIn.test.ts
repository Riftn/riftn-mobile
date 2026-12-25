import { verifyEmailCode } from '../services/auth.service';
import { apiClient } from '../lib/api.client';
import { supabase } from '../services/supabase';

jest.mock('../services/supabase', () => ({ supabase: { auth: { verifyOtp: jest.fn(), signOut: jest.fn() } } }));

const auth = supabase.auth as unknown as { verifyOtp: jest.Mock; signOut: jest.Mock };
const post = jest.spyOn(apiClient, 'post');

beforeEach(() => {
  auth.verifyOtp.mockResolvedValue({ data: { session: { access_token: 'supabase-token' } }, error: null });
  auth.signOut.mockReset().mockResolvedValue({ error: null });
});

it('drops only its own e-mail sign-in, so the phone and the computer stay signed in', async () => {
  post.mockResolvedValue({ token: 'riftn-token', user: { address: '0xabc' } });
  await expect(verifyEmailCode('me@example.com', '123456')).resolves.toEqual({ address: '0xabc' });
  expect(auth.signOut.mock.calls).toEqual([[{ scope: 'local' }]]);
});

it('drops it when the account could not be opened too', async () => {
  post.mockRejectedValue(new Error('offline'));
  await expect(verifyEmailCode('me@example.com', '123456')).rejects.toThrow('offline');
  expect(auth.signOut.mock.calls).toEqual([[{ scope: 'local' }]]);
});
