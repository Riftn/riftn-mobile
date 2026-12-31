import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/ui/ThemePanel', () => 'ThemePanel');
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/ui/GlassIndicator', () => ({ __esModule: true, default: 'GlassIndicator', GLASS_SHADOW: {} }));
jest.mock('../../components/page/PageKit', () => ({ KitButton: 'KitButton' }));
jest.mock('../../components/Tip/GlassTipSheet', () => 'GlassTipSheet');
jest.mock('../../libs', () => ({ formatCompactNumber: String, toastSuccess: jest.fn() }));
let mockTick: () => void = () => {};
jest.mock('../../hooks/useFocusedInterval', () => ({ useFocusedInterval: (fn: () => void) => { mockTick = fn; } }));
const mockNow = jest.fn();
const mockTell = jest.fn();
jest.mock('../../services/tvRequest.service', () => ({
  getTvNowPlaying: () => mockNow(),
  tellTvAboutTip: (...a: unknown[]) => mockTell(...a),
}));

import NowOnTvCard from '../../components/TV/NowOnTvCard';

const post = { id: 'tv', deviceName: 'Living room', tokenId: 7, title: 'Night drive', creatorAddress: '0xaaa', creatorName: 'Mia' };

it('tips the creator that was on screen when Tip was pressed, then tells the TV once', async () => {
  mockNow.mockResolvedValue([post]);
  const view = render(<NowOnTvCard />);
  await waitFor(() => expect(view.getByText('Night drive')).toBeTruthy());
  fireEvent(view.UNSAFE_getByType('KitButton' as any), 'press');

  mockNow.mockResolvedValue([{ ...post, tokenId: 8, title: 'Next', creatorAddress: '0xbbb', creatorName: 'Leo' }]);
  await act(async () => { mockTick(); });
  const sheet = view.UNSAFE_getByType('GlassTipSheet' as any);
  expect(sheet.props).toMatchObject({ toAddress: '0xaaa', tokenId: 7, recipientName: 'Mia' });

  await act(async () => { sheet.props.onSuccess(500); });
  expect(mockTell.mock.calls).toEqual([['tv', 500, 'Mia']]);
  expect(view.UNSAFE_queryByType('GlassTipSheet' as any)).toBeNull();
});

it('shows nothing when no TV is playing', async () => {
  mockNow.mockResolvedValue([]);
  const onChange = jest.fn();
  const view = render(<NowOnTvCard onChange={onChange} />);
  await waitFor(() => expect(onChange).toHaveBeenCalledWith(false));
  expect(view.toJSON()).toBeNull();
});
