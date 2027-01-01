import { translateCopy as _translateCopy } from '../i18n/copy';

/**
 * The whole timeout sentence for each label callers pass, so the label is never
 * a translated fragment dropped into a translated sentence. Labels stay English:
 * they are ids here and in logs.
 */
const TIMEOUT_COPY: Record<string, () => string> = {
  'Wallet network': () => _translateCopy('copy.46b026729598', { defaultValue: 'The wallet took too long to answer. Try again.' }),
  'Wallet address': () => _translateCopy('copy.e0e78b0ea250', { defaultValue: 'The wallet took too long to answer. Try again.' }),
  'Wallet account': () => _translateCopy('copy.dddd7b822f00', { defaultValue: 'The wallet took too long to answer. Try again.' }),
  'Swap route': () => _translateCopy('copy.1952ecd82070', { defaultValue: 'Finding a price took too long. Try again.' }),
  'Token allowance': () => _translateCopy('copy.46b954374a0c', { defaultValue: 'This took too long. Try again.' }),
  'Position allowance': () => _translateCopy('copy.3a145293a6b0', { defaultValue: 'This took too long. Try again.' }),
  'Token balance': () => _translateCopy('copy.5a5d2d94586f', { defaultValue: 'Your balance took too long to load. Try again.' }),
  'Balance': () => _translateCopy('copy.9415b6bf7754', { defaultValue: 'Your balance took too long to load. Try again.' }),
  'Pool state': () => _translateCopy('copy.4dea37c7724e', { defaultValue: 'The pool took too long to load. Try again.' }),
  'Pool preparation': () => _translateCopy('copy.1a8ff10747a9', { defaultValue: 'This took too long. Try again.' }),
  'Position refresh': () => _translateCopy('copy.2517711c53c7', { defaultValue: 'Your positions took too long to load. Try again.' }),
  'Transaction receipt': () => _translateCopy('copy.a26c02fdb7ba', { defaultValue: 'Still waiting for the transaction. Try again.' }),
  'Solana RPC': () => _translateCopy('copy.f87a0a5ea200', { defaultValue: 'Solana is slow right now. Try again.' }),
  'Prices': () => _translateCopy('copy.b27b5bb05615', { defaultValue: 'Prices took too long to load. Try again.' }),
  'Cross-chain quote': () => _translateCopy('copy.2f3ae8cbb598', { defaultValue: 'Finding a price took too long. Try again.' }),
  'Shared market': () => _translateCopy('copy.010d4549ec72', { defaultValue: 'The market took too long to load. Try again.' }),
  'Listing registration': () => _translateCopy('copy.bf784eb444ab', { defaultValue: 'Saving the listing took too long. Try again.' }),
};

function timeoutMessage(label: string): string {
  const copy = Object.prototype.hasOwnProperty.call(TIMEOUT_COPY, label) ? TIMEOUT_COPY[label] : undefined;
  if (copy) return copy();
  // "ETH balance", "BNB balance", "DHB balance": a ticker or chain name, which stays as it is.
  const balance = label.match(/^(\S+) balance$/);
  if (balance) return _translateCopy('copy.28f188c0643e', { defaultValue: 'Your {{value1}} balance took too long to load. Try again.', value1: balance[1] });
  return _translateCopy('copy.8dd314ec09cd', { defaultValue: '{{value1}} took too long. Try again.', value1: label });
}

/** Use only for reads/preparation. Never race a submitted transaction against a retry timer. */
export async function readWithTimeout<T>(read: Promise<T>, label: string, milliseconds = 15000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([read, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(timeoutMessage(label))), milliseconds);
    })]);
  } finally { if (timer) clearTimeout(timer); }
}
export type OrderStage = 'quote' | 'wallet' | 'balance' | 'tokenApproval' | 'permitApproval' | 'submit' | 'confirm';
