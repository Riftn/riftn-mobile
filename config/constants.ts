import { translateCopy as _translateCopy } from '../i18n/copy';
import BaseIcon from "../assets/chains/base-icon.png";
import EthIcon from "../assets/chains/ethereum-icon.png";
import BnbIcon from "../assets/chains/bnb-icon.png";
import BnbTestnet from "../assets/chains/bnb-icon.png";
import GorliTestnet from "../assets/chains/gorli-icon.png";
// Placeholder mark in the monochrome house style — swap for the official
// Robinhood Chain logo once we have one we are licensed to ship.
import RobinhoodIcon from "../assets/chains/robinhood-icon.png";
import ArcIcon from "../assets/chains/arc-icon.png";

// export const isDevMode = env.APP_ENV === "development";
export const isDevMode = false;

export enum ChainId {
  MAINNET = 1,
  ROPSTEN = 3,
  RINKEBY = 4,
  GORLI = 5,
  KOVAN = 42,
  BSC_MAINNET = 56,
  BSC_TESTNET = 97,
  HECO_MAINNET = 128,
  HECO_TESTNET = 256,
  FANTOM_MAINNET = 250,
  AVALANCHE_MAINNET = 43114,
  OKEX_MAINNET = 66,
  POLYGON_MAINNET = 137,
  BASE_MAINNET = 8453,
  // Robinhood Chain — Arbitrum Orbit L2 settling to Ethereum, ETH for gas.
  ROBINHOOD_MAINNET = 4663,
  ROBINHOOD_TESTNET = 46630,
  // Arc — Circle's L1, USDC for gas. Wallet-only (see libs/arc-wallet.ts).
  ARC_MAINNET = 5042,
  SEPOLIA = 11155111,
}

/**
 * Robinhood Chain runs the v3 stream contracts, whose mint and bounty-claim
 * authorisations are EIP-712 rather than v1's packed `personal_sign`. The API
 * marks a v3 response with `sigVersion: 3`; this is the check for the paths
 * that need to know before the call goes out.
 */
export const isV3Chain = (chainId: number): boolean =>
  chainId === ChainId.ROBINHOOD_MAINNET || chainId === ChainId.ROBINHOOD_TESTNET;

/** The zero address means "native currency" to a v3 controller. */
export const NATIVE_TOKEN_ADDRESS = "0x0000000000000000000000000000000000000000";

/**
 * DHB is not on Robinhood Chain yet.
 *
 * Not an invented placeholder: Robinhood Chain runs the standard Arbitrum
 * token bridge, and its live L2 Gateway Router resolves DHB-on-Ethereum
 * (0x99BB…8EC0) to the address below. It holds no code today; bridging DHB
 * from L1 deploys it exactly there and this config starts working unchanged.
 */
export const DHB_ROBINHOOD_PENDING_BRIDGE_ADDRESS =
  "0x7Ae0d21a4c650C857051814c11A82F5E9Ca64b89";

/** Token addresses read off Robinhood Chain itself. USDT/USDC are 6 decimals. */
export const ROBINHOOD_TOKENS = {
  ETH: NATIVE_TOKEN_ADDRESS,
  WETH: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
  USDT: "0xe246bC49b0598D7cD9F0Ead48b885034f1254380",
  USDC: "0x80E0e24718DBFcaD49eCaa6f1e6C89A190586cA8",
};

export const chainIcons: Record<number, any> = {
  [ChainId.MAINNET]: EthIcon,
  [ChainId.BASE_MAINNET]: BaseIcon,
  [ChainId.BSC_MAINNET]: BnbIcon,
  [ChainId.BSC_TESTNET]: BnbTestnet,
  [ChainId.GORLI]: GorliTestnet,
  [ChainId.ROBINHOOD_MAINNET]: RobinhoodIcon,
  [ChainId.ARC_MAINNET]: ArcIcon,
  [ChainId.SEPOLIA]: "https://sepolia.etherscan.io/images/logo-128.png",
};

export const streamInfoKeys = {
  isLockContent: "isLockContent",
  lockContentContractAddress: "lockContentContractAddress",
  lockContentTokenSymbol: "lockContentTokenSymbol",
  lockContentAmount: "lockContentAmount",
  lockContentChainIds: "lockContentChainIds",
  /** Holders of this NFT id (or lockContentAmount of its fractions) only. */
  lockContentNftTokenId: "lockContentNftTokenId",
  isPayPerView: "isPayPerView",
  payPerViewContractAddress: "payPerViewContractAddress",
  payPerViewTokenSymbol: "payPerViewTokenSymbol",
  payPerViewAmount: "payPerViewAmount",
  payPerViewChainIds: "payPerViewChainIds",
  isAddBounty: "isAddBounty",
  addBountyTokenSymbol: "addBountyTokenSymbol",
  addBountyFirstXViewers: "addBountyFirstXViewers",
  addBountyFirstXComments: "addBountyFirstXComments",
  addBountyFirstXLikes: "addBountyFirstXLikes",
  addBountyFirstXFollows: "addBountyFirstXFollows",
  addBountyAmount: "addBountyAmount",
  addBountyChainId: "addBountyChainId",
};

const devTokens = [
  {
    value: "dhb",
    label: "DHB",
    symbol: "DHB",
    customAbbreviation: "dhb",
    chainId: 97,
    isSubscriptionSupported: true,
    address: "0xeb6ACdcfe1F13187126A504d56f7970bf6f3C5E1",
    iconUrl: "/icons/DHB.png",
    decimals: 18,
  },
  {
    value: "dhb",
    label: "DHB",
    symbol: "DHB",
    customAbbreviation: "dhb",
    chainId: 5,
    address: "0x0F0fBE6FB65AaCE87D84f599924f6524b4F8d858",
    iconUrl: "/icons/DHB.png",
    decimals: 18,
  },
  {
    value: "busd",
    get label() { return _translateCopy("copy.bd4ef74463ac", { defaultValue: "BUSD" }); },
    symbol: "BUSD",
    customAbbreviation: "busd",
    chainId: 97,
    address: "0x53D4A05DF7caAf3302184B774855EcBe2a50bD3E",
    iconUrl: "https://cryptologos.cc/logos/binance-usd-busd-logo.png?v=024",
    decimals: 18,
  },
  {
    value: "usdc",
    label: "USDC",
    symbol: "USDC",
    customAbbreviation: "usdc",
    chainId: 97,
    isSubscriptionSupported: true,
    address: "0x4131fd3F1206d48A89410EE610BF1949934e0a72",
    iconUrl: "https://cryptologos.cc/logos/usd-coin-usdc-logo.png?v=024",
    decimals: 18,
  },
  {
    value: "eth",
    label: "ETH",
    symbol: "ETH",
    customAbbreviation: "eth",
    chainId: 56,
    address: "0x2170Ed0880ac9A755fd29B2688956BD959F933F8", // Update to relevant address if needed
    iconUrl: "https://cryptologos.cc/logos/ethereum-eth-logo.png?v=024",
    decimals: 18,
  },
  {
    value: "bnb",
    label: "BNB",
    symbol: "BNB",
    customAbbreviation: "bnb",
    chainId: 56,
    address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", // Update to relevant address if needed
    iconUrl: "https://cryptologos.cc/logos/binance-coin-bnb-logo.png?v=024",
    decimals: 18,
  },
];

const productionTokens = [
  {
    value: "dhb",
    label: "DHB",
    symbol: "DHB",
    customAbbreviation: "dhb",
    chainId: 8453,
    address: "0xD20ab1015f6a2De4a6FdDEbAB270113F689c2F7c",
    iconUrl: "/icons/DHB.png",
    mintBlockNumber: 16428469,
    decimals: 18,
    isSubscriptionSupported: true,
  },
  {
    value: "usdc",
    label: "USDC",
    symbol: "USDC",
    customAbbreviation: "usdc",
    chainId: 8453,
    address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    iconUrl: "/icons/tokens/USDC.png",
    decimals: 6,
    isSubscriptionSupported: true,
  },
  {
    value: "weth",
    label: "WETH",
    symbol: "WETH",
    customAbbreviation: "weth",
    chainId: 8453,
    address: "0x4200000000000000000000000000000000000006",
    iconUrl: "/icons/tokens/eth.png",
    decimals: 18,
  },
  {
    value: "usdt",
    label: "USDT",
    symbol: "USDT",
    customAbbreviation: "usdt",
    chainId: 8453,
    address: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2",
    iconUrl: "/icons/tokens/USDT.png",
    decimals: 6,
    isSubscriptionSupported: true,
  },
  // Ethereum Mainnet
  {
    value: "dhb",
    label: "DHB",
    symbol: "DHB",
    customAbbreviation: "dhb",
    chainId: 1,
    address: "0x99BB69Ee1BbFC7706C3ebb79b21C5B698fe58EC0",
    iconUrl: "/icons/tokens/DHB.png",
    decimals: 18,
    isSubscriptionSupported: true,
  },
  {
    value: "usdc",
    label: "USDC",
    symbol: "USDC",
    customAbbreviation: "usdc",
    chainId: 1,
    address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    iconUrl: "/icons/tokens/USDC.png",
    decimals: 6,
    isSubscriptionSupported: true,
  },
  {
    value: "usdt",
    label: "USDT",
    symbol: "USDT",
    customAbbreviation: "usdt",
    chainId: 1,
    address: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    iconUrl: "/icons/tokens/USDT.png",
    decimals: 6,
    isSubscriptionSupported: true,
  },
  // BSC
  {
    value: "dhb",
    label: "DHB",
    symbol: "DHB",
    customAbbreviation: "dhb",
    chainId: 56,
    address: "0x680D3113caf77B61b510f332D5Ef4cf5b41A761D",
    iconUrl: "/icons/tokens/DHB.png", // Update to relevant image URL if needed
    mintBlockNumber: 24867920,
    decimals: 18,
    isSubscriptionSupported: true,
  },
  {
    value: "usdc",
    label: "USDC",
    symbol: "USDC",
    customAbbreviation: "usdc",
    chainId: 56,
    address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
    iconUrl: "/icons/tokens/USDC.png",
    decimals: 18,
    isSubscriptionSupported: true,
  },
  {
    value: "usdt",
    label: "USDT",
    symbol: "USDT",
    customAbbreviation: "usdt",
    chainId: 56,
    address: "0x55d398326f99059ff775485246999027b3197955",
    iconUrl: "/icons/tokens/USDT.png",
    decimals: 18,
    isSubscriptionSupported: true,
  },
];
export const supportedTokens = isDevMode ? devTokens : productionTokens;
export const supportedCurrencies = [
  { code: "usd", enabled: true },
  { code: "aed", enabled: true },
  { code: "ars", enabled: true },
  { code: "aud", enabled: true },
  { code: "bdt", enabled: true },
  { code: "bhd", enabled: true },
  { code: "bmd", enabled: true },
  { code: "brl", enabled: true },
  { code: "cad", enabled: true },
  { code: "chf", enabled: true },
  { code: "clp", enabled: true },
  { code: "cny", enabled: true },
  { code: "czk", enabled: true },
  { code: "dkk", enabled: true },
  { code: "eur", enabled: true },
  { code: "gbp", enabled: true },
  { code: "gel", enabled: true },
  { code: "hkd", enabled: true },
  { code: "huf", enabled: true },
  { code: "idr", enabled: true },
  { code: "ils", enabled: true },
  { code: "inr", enabled: true },
  { code: "jpy", enabled: true },
  { code: "krw", enabled: true },
  { code: "kwd", enabled: true },
  { code: "lkr", enabled: true },
  { code: "mmk", enabled: true },
  { code: "mxn", enabled: true },
  { code: "myr", enabled: true },
  { code: "ngn", enabled: true },
  { code: "nok", enabled: true },
  { code: "nzd", enabled: true },
  { code: "php", enabled: true },
  { code: "pkr", enabled: true },
  { code: "pln", enabled: true },
  { code: "rub", enabled: true },
  { code: "sar", enabled: true },
  { code: "sek", enabled: true },
  { code: "sgd", enabled: true },
  { code: "thb", enabled: true },
  { code: "try", enabled: true },
  { code: "twd", enabled: true },
  { code: "uah", enabled: true },
  { code: "vef", enabled: true },
  { code: "vnd", enabled: true },
  { code: "zar", enabled: true },
];

export const supportedTokensForLockContent = supportedTokens.filter(
  (e) => e.symbol === "DHB"
);
// export const supportedTokensForPPV = supportedTokens;
// export const supportedTokensForAddBounty = supportedTokens;
export const supportedTokensForPPV = supportedTokensForLockContent;
export const supportedTokensForAddBounty = supportedTokensForLockContent;

export const supportedChainIdsForMinting = [
  ChainId.BASE_MAINNET,
  ChainId.BSC_MAINNET,
  ChainId.MAINNET,
];
export const supportedChainIds = isDevMode
  ? [ChainId.BSC_TESTNET, ChainId.GORLI]
  : [ChainId.BASE_MAINNET, ChainId.BSC_MAINNET, ChainId.MAINNET];
export const defaultChainId = isDevMode ? ChainId.GORLI : ChainId.BASE_MAINNET;
export const defaultTokenSymbol = "DHB";
export const limitTip = 1_000_000_000;

export const MULTICALL2_ADDRESSES: { [chainId: number]: string } = {
  [ChainId.MAINNET]: "0x5BA1e12693Dc8F9c48aAD8770482f4739bEeD696",
  [ChainId.ROPSTEN]: "0x5BA1e12693Dc8F9c48aAD8770482f4739bEeD696",
  [ChainId.RINKEBY]: "0x5BA1e12693Dc8F9c48aAD8770482f4739bEeD696",
  [ChainId.GORLI]: "0x5BA1e12693Dc8F9c48aAD8770482f4739bEeD696",
  [ChainId.KOVAN]: "0x5BA1e12693Dc8F9c48aAD8770482f4739bEeD696",
  [ChainId.BSC_MAINNET]: "0x41B90b73a88804f2aed1C4672b3dbA74eb9A92ce",
  [ChainId.BSC_TESTNET]: "0x80d0d36d9E3Cb0Bd4561beB1d9d1cC8e1a33F5b1",
  [ChainId.FANTOM_MAINNET]: "0xbb804a896E1A6962837c0813a5F89fDb771d808f",
  [ChainId.AVALANCHE_MAINNET]: "0x84514BeaaF8f9a4cbe25A9C5a7EBdd16B4FE7154",
  [ChainId.OKEX_MAINNET]: "0xdf4CDd4b8F1790f62a91Bcc4cb793159c641B1bd",
  [ChainId.POLYGON_MAINNET]: "0x275617327c958bD06b5D6b871E7f491D76113dd8",
  [ChainId.BASE_MAINNET]: "0x944afB839712DfF2cCf83D2DaAf34A04B029B2B7",
};

export const DHB_ADDRESSESS: { [chainId: number]: string } = {
  [ChainId.MAINNET]: "0x99BB69Ee1BbFC7706C3ebb79b21C5B698fe58EC0",
  [ChainId.ROPSTEN]: "0x5BA1e12693Dc8F9c48aAD8770482f4739bEeD696",
  [ChainId.RINKEBY]: "0x5BA1e12693Dc8F9c48aAD8770482f4739bEeD696",
  [ChainId.GORLI]: "0x0F0fBE6FB65AaCE87D84f599924f6524b4F8d858",
  [ChainId.KOVAN]: "0x5BA1e12693Dc8F9c48aAD8770482f4739bEeD696",
  [ChainId.BSC_MAINNET]: "0x680D3113caf77B61b510f332D5Ef4cf5b41A761D",
  [ChainId.BSC_TESTNET]: "0x06EdA7889330031a8417f46e4C771C628c0b6418",
  [ChainId.FANTOM_MAINNET]: "0xbb804a896E1A6962837c0813a5F89fDb771d808f",
  [ChainId.AVALANCHE_MAINNET]: "0x84514BeaaF8f9a4cbe25A9C5a7EBdd16B4FE7154",
  [ChainId.OKEX_MAINNET]: "0xdf4CDd4b8F1790f62a91Bcc4cb793159c641B1bd",
  [ChainId.POLYGON_MAINNET]: "0x6051e59eb50BB568415B6C476Fbd394EEF83834D",
  [ChainId.BASE_MAINNET]: "0xD20ab1015f6a2De4a6FdDEbAB270113F689c2F7c",
};

export const durations = [
  { get title() { return _translateCopy("copy.cd8c117e6dd5", { defaultValue: "1 month" }); }, value: 1, tier: 1 },
  { get title() { return _translateCopy("copy.bfd45132a8c6", { defaultValue: "3 months" }); }, value: 3, tier: 2 },
  { get title() { return _translateCopy("copy.8ed94b4cf82d", { defaultValue: "6 months" }); }, value: 6, tier: 3 },
  { get title() { return _translateCopy("copy.91647badc37b", { defaultValue: "1 year" }); }, value: 12, tier: 4 },
  { get title() { return _translateCopy("copy.6f6a6d94fb43", { defaultValue: "lifetime" }); }, value: 999, tier: 5 },
];

export enum StreamStatus {
  OFFLINE = "OFFLINE",
  LIVE = "LIVE",
  ENDED = "ENDED",
  SCHEDULED = "SCHEDULED",
}

export const LIVEPEER_RTMP_SERVER = "rtmp://rtmp.livepeer.com/live";
