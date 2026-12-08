const sensitive = /^(?:authorization|cookie|setcookie|password|passphrase|mnemonic|seed(?:phrase)?|privatekey|secret|(?:access|refresh|id|push|auth)?token|tokenhash|signature|xwalletsession|xapikey)$/i;

function scrubText(value: string): string {
  return value
    .replace(/\bBearer\s+[^\s"',]+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[redacted]')
    .replace(/0x[\da-f]{40}\.\d{1,12}\.[\da-f]{64}/gi, '[redacted]')
    .replace(/\b(?:0x)?[\da-f]{64}\b/gi, '[redacted]')
    .replace(/(\/(?:overlay|communities\/join)\/)[^\s/?#"']+/gi, '$1[redacted]')
    .replace(/([?&#](?:code|token|token_hash|access_token|refresh_token|key|signature|session)=)[^&#\s"']+/gi, '$1[redacted]')
    .replace(/(["']?(?:password|passphrase|mnemonic|seed[_ -]?phrase|private[_ -]?key|authorization|x-wallet-session|(?:access|refresh|id|push|auth)?[_-]?token)["']?\s*[:=]\s*)[^\n]*/gi, '$1[redacted]');
}

/** Copy diagnostic data before it reaches a console, retry queue or network. */
export function redactDiagnostic<T>(input: T): T {
  const seen = new WeakSet<object>();
  function visit(value: unknown, depth: number): unknown {
    if (depth > 8) return '[truncated]';
    if (typeof value === 'string') return scrubText(value);
    if (!value || typeof value !== 'object' || value instanceof Date) return value;
    if (seen.has(value)) return '[circular]';
    seen.add(value);
    if (value instanceof Error) return { message: scrubText(value.message), stack: scrubText(value.stack || '') };
    if (Array.isArray(value)) return value.slice(0, 100).map(item => visit(item, depth + 1));
    return Object.fromEntries(Object.entries(value).slice(0, 100).map(([key, child]) =>
      [key, sensitive.test(key.replace(/[_-]/g, '')) ? '[redacted]' : visit(child, depth + 1)]));
  }
  return visit(input, 0) as T;
}
