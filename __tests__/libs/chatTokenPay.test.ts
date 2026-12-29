const mockTip = jest.fn();
let mockMade = 0;
jest.mock('../../services/app-tokens.service', () => ({
  tipWithAppTokens: (input: unknown) => mockTip(input),
  newAppTokenKey: () => `key-${++mockMade}`,
}));

import { payInChat, settleChatPayment } from '../../libs/chat-token-pay';

const buy = (ref: string, amount = 100) => payInChat({ ref, to: '0xabc', amount });
const keys = () => mockTip.mock.calls.map(([input]) => input.key);

beforeEach(() => { mockTip.mockReset(); mockTip.mockResolvedValue({ receipt: 'app:r', balance: '5' }); });

describe('paying in a chat', () => {
  it('sends the exact amount to the other person', async () => {
    expect(await buy('a', 0.29)).toEqual({ receipt: 'app:r', balance: '5' });
    expect(mockTip).toHaveBeenCalledWith(expect.objectContaining({ to: '0xabc', amount: '0.29' }));
    await buy('a2', 5000);
    expect(mockTip).toHaveBeenLastCalledWith(expect.objectContaining({ amount: '5000' }));
  });

  it('reuses the key when the answer never came', async () => {
    mockTip.mockRejectedValueOnce(new Error('Failed to fetch'));
    await expect(buy('b')).rejects.toThrow();
    await buy('b');
    expect(keys()[0]).toBe(keys()[1]);
  });

  it('starts over after the server refused', async () => {
    mockTip.mockRejectedValueOnce(Object.assign(new Error('Not enough'), { status: 402 }));
    await expect(buy('c')).rejects.toThrow('Not enough');
    await buy('c');
    expect(keys()[0]).not.toBe(keys()[1]);
  });

  it('never pays twice for one thing, and pays again once it is settled', async () => {
    await buy('d');
    await buy('d');
    expect(mockTip).toHaveBeenCalledTimes(1);
    settleChatPayment('d');
    await buy('d');
    expect(mockTip).toHaveBeenCalledTimes(2);
  });
});
