import { act, renderHook } from '@testing-library/react-native';
import { isSubscriberGated } from '../../libs/content-gate';
import { clearUnlockedTokens, markPlanUnlocked } from '../../libs/unlocked-tokens';
import { useUnlockedItem } from '../../libs/unlocked-item';
import { getNFT } from '../../services/nft.service';

jest.mock('../../services/nft.service', () => ({ getNFT: jest.fn() }));

const plan = { id: '43', _id: 'aa43', chains: [{ chainId: 8453, isPublished: true }], alreadySubscribed: false };
const other = { ...plan, id: '44', _id: 'aa44' };
const post = { tokenId: 12354, imageUrls: ['blurred'], description: 'First line…', plansDetails: [plan] };

beforeEach(() => { act(() => clearUnlockedTokens()); (getNFT as jest.Mock).mockReset(); });

test('only the plan that covers the post opens it, and signing out locks it again', () => {
  expect(isSubscriberGated([plan], false)).toBe(true);
  act(() => markPlanUnlocked(other));
  expect(isSubscriberGated([plan], false)).toBe(true);
  act(() => markPlanUnlocked(plan));
  expect(isSubscriberGated([plan], false)).toBe(false);
  act(() => clearUnlockedTokens());
  expect(isSubscriberGated([plan], false)).toBe(true);
});

test('a card on screen swaps its blurred copy for the real one after the payment', async () => {
  (getNFT as jest.Mock).mockResolvedValue({ result: { imageUrls: ['signed'], description: 'The whole text' } });
  const { result } = renderHook(() => useUnlockedItem(post));
  const shown = () => `${result.current.imageUrls[0]} ${result.current.description}`;
  expect(getNFT).not.toHaveBeenCalled();
  await act(async () => { markPlanUnlocked(plan); });
  expect(shown()).toBe('signed The whole text');
  expect(getNFT).toHaveBeenCalledTimes(1);
  act(() => clearUnlockedTokens());
  expect(shown()).toBe('blurred First line…');
});
