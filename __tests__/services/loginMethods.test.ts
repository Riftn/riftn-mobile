const mockInvoke = jest.fn();
const mockTelegramPayload = jest.fn();
let mockSessionUid: string | null = 'uid-1';
let mockStoredUid: string | null = 'uid-1';

jest.mock('../../services/supabase', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => mockInvoke(...a) } } }));
jest.mock('../../libs/auth.utils', () => ({ getStoredSupabaseUserId: async () => mockStoredUid }));
jest.mock('../../services/auth/supabaseAuth.service', () => ({
  getSupabaseUserId: async () => mockSessionUid,
  requestTelegramPayload: () => mockTelegramPayload(),
  sendPhoneOtp: jest.fn(),
}));

import { getLoginMethods, linkPhone, linkTelegram, loginMethodsEnabled } from '../../services/auth/loginMethods.service';

const methods = { phone: '+34 ••• 340', email: null, telegram: null };

describe('login methods', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    mockTelegramPayload.mockReset();
    mockSessionUid = mockStoredUid = 'uid-1';
  });

  it('stays off until the server part answers, then asks again', async () => {
    mockInvoke.mockResolvedValueOnce({ data: null, error: { message: 'not found' } });
    expect(await loginMethodsEnabled()).toBe(false);
    mockInvoke.mockResolvedValueOnce({ data: { enabled: true }, error: null });
    expect(await loginMethodsEnabled()).toBe(true);
  });

  it('never touches a login that belongs to another saved profile', async () => {
    mockStoredUid = 'uid-2';
    expect(await getLoginMethods()).toBeNull();
    await expect(linkPhone('+34600111340', '123456')).rejects.toThrow('Sign in again');
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('shows what the server refused', async () => {
    mockInvoke.mockResolvedValue({ data: { error: 'That number opens another account.' }, error: null });
    await expect(linkPhone('+34600111340', '123456')).rejects.toThrow('That number opens another account.');
  });

  it('links Telegram with its signed answer, and does nothing when the page was closed', async () => {
    mockTelegramPayload.mockResolvedValueOnce(null);
    expect(await linkTelegram()).toBeNull();
    expect(mockInvoke).not.toHaveBeenCalled();
    mockTelegramPayload.mockResolvedValueOnce('signed');
    mockInvoke.mockResolvedValue({ data: { methods }, error: null });
    expect(await linkTelegram()).toEqual(methods);
    expect(mockInvoke).toHaveBeenCalledWith('login-methods', { body: { action: 'link-telegram', tgAuthResult: 'signed' } });
  });
});
