import { Linking } from 'react-native';

/** Opens the pairing inside the wallet app on the same phone. */
export const PHONE_WALLETS = [
  { name: 'MetaMask', link: 'https://metamask.app.link/wc?uri=', open: 'metamask://' },
  { name: 'Trust Wallet', link: 'https://link.trustwallet.com/wc?uri=', open: 'trust://' },
  { name: 'SafePal', link: 'https://link.safepal.io/wc?uri=', open: 'safepalwallet://' },
];

/**
 * Straight to the wallet app. Its website is only for phones without it: on
 * some Androids that page opens even with the wallet installed, and "Open"
 * there starts the wallet without the pairing.
 */
export const openPairing = (app: { link: string; open: string }, uri: string) =>
  Linking.openURL(`${app.open}wc?uri=${encodeURIComponent(uri)}`)
    .catch(() => Linking.openURL(`${app.link}${encodeURIComponent(uri)}`))
    .catch(() => {});
