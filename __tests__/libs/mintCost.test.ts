jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('nativewind/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('../../components/ui/GlassModal', () => 'GlassModal');
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/Collect/EditionOptions', () => 'EditionOptions');
jest.mock('../../components/common/MintHomeAllowance', () => 'MintHomeAllowance');
jest.mock('../../context/ThemeContext', () => ({ useThemeRootStyle: () => null }));
jest.mock('../../config/constants', () => ({ chainIcons: {}, supportedChainIdsForMinting: [] }));
jest.mock('../../libs/tip-funding', () => ({ TIP_CHAIN_NAMES: {} }));
jest.mock('../../libs/auth.utils', () => ({ getAuthMethod: jest.fn() }));
jest.mock('../../services/nft.service', () => ({ getMintFee: jest.fn() }));

import { describeCost } from '../../components/common/MintChainSheet';

const t = ((_: string, o: any) => o.defaultValue.replace('{{usd}}', o.usd ?? '').replace('{{amount}}', o.amount ?? '')) as any;

it('never says "about less than", and gives a row the bare amount', () => {
  const tiny = describeCost({ gasCostUsd: 0.002, gasCost: 0.0000012, gasSymbol: 'ETH' } as any, false, t);
  expect(tiny?.primary).toBe('< $0.01 gas');
  expect(tiny?.amount).toMatch(/ETH$/);
  expect(describeCost({ gasCostUsd: 1.5, gasCost: 0.001, gasSymbol: 'ETH' } as any, false, t)?.primary).toBe('≈ $1.50 gas');
});

it('never calls a mint free where the wallet pays the network fee', () => {
  expect(describeCost({ ownGas: true, chargeable: false, amount: 0.0003, gasCostUsd: 0.5, gasCost: 0.0003, gasSymbol: 'ETH' } as any, true, t))
    .toMatchObject({ primary: '≈ $0.50 gas', amount: '0.0003 ETH' });
});
