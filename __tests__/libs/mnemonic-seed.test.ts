import { ethers } from 'ethers';

jest.mock('../../libs/logger', () => ({ createLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }) }));
const mockPbkdf2 = jest.fn();
jest.mock('react-native-quick-crypto', () => ({ pbkdf2Sync: (...args: unknown[]) => mockPbkdf2(...args) }), { virtual: true });

const phrase = 'test test test test test test test test test test test junk';
const real = (...args: any[]) => (require('crypto').pbkdf2Sync as any)(...args);

beforeEach(() => { jest.resetModules(); mockPbkdf2.mockReset(); });

it('derives the same wallet as ethers with the native seed', () => {
  mockPbkdf2.mockImplementation(real);
  const { deriveFromSecret } = require('../../libs/wallet-core/derive');
  for (const words of [phrase, ethers.utils.entropyToMnemonic(ethers.utils.randomBytes(16)), ethers.utils.entropyToMnemonic(ethers.utils.randomBytes(32))]) {
    const expected = ethers.Wallet.fromMnemonic(words, "m/44'/60'/0'/0/0");
    const derived = deriveFromSecret(words);
    expect(derived.ethAddress).toBe(expected.address);
    expect(derived.ethPrivateKey).toBe(expected.privateKey);
  }
  // One check vector, then one pass per wallet.
  expect(mockPbkdf2).toHaveBeenCalledTimes(4);
});

it('never uses a native answer that fails the published vector', () => {
  mockPbkdf2.mockReturnValue(Buffer.alloc(64, 7));
  const { deriveFromSecret } = require('../../libs/wallet-core/derive');
  expect(deriveFromSecret(phrase).ethAddress).toBe('0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266');
  expect(deriveFromSecret(phrase).ethAddress).toBe('0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266');
  expect(mockPbkdf2).toHaveBeenCalledTimes(1);
});

it('falls back when the phone has no native module', () => {
  mockPbkdf2.mockImplementation(() => { throw new Error('not linked'); });
  const { deriveFromSecret } = require('../../libs/wallet-core/derive');
  expect(deriveFromSecret(phrase).ethAddress).toBe('0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266');
});

it('still refuses words that are not a phrase', () => {
  mockPbkdf2.mockImplementation(real);
  const { deriveFromSecret } = require('../../libs/wallet-core/derive');
  expect(() => deriveFromSecret('test test test')).toThrow();
});
