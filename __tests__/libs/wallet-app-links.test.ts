import { Linking } from 'react-native';
import { openPairing, PHONE_WALLETS } from '../../libs/wallet-app-links';

const uri = 'wc:abc@2?relay-protocol=irn&symKey=1';
const trust = PHONE_WALLETS.find(app => app.name === 'Trust Wallet')!;

afterEach(() => jest.restoreAllMocks());

it('hands the pairing to the wallet app itself', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  await openPairing(trust, uri);
  expect(open.mock.calls).toEqual([[`trust://wc?uri=${encodeURIComponent(uri)}`]]);
});

it('goes to the wallet website when the app is not on the phone', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('no app')).mockResolvedValue(true);
  await openPairing(trust, uri);
  expect(open).toHaveBeenLastCalledWith(`https://link.trustwallet.com/wc?uri=${encodeURIComponent(uri)}`);
});
