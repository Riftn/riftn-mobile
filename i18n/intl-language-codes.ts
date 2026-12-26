/**
 * Our code for Traditional Chinese is `zh_tw`. Browsers and phones only accept
 * a hyphen (`zh-tw`) when they format dates and numbers, and throw on the
 * underscore: one "Joined May 2023" line took down every profile page.
 *
 * The language code reaches those formatters from a hundred or so screens, so
 * the underscore is swapped here, once, rather than at every call.
 */
const withHyphens = (locales: unknown): unknown => {
  if (typeof locales === 'string') return locales.includes('_') ? locales.replace(/_/g, '-') : locales;
  if (Array.isArray(locales)) return locales.map(withHyphens);
  return locales;
};

const CONSTRUCTORS = [
  'Collator', 'DateTimeFormat', 'DisplayNames', 'ListFormat', 'Locale',
  'NumberFormat', 'PluralRules', 'RelativeTimeFormat', 'Segmenter',
];

const METHODS: [object, string, number][] = [
  [Date.prototype, 'toLocaleString', 0],
  [Date.prototype, 'toLocaleDateString', 0],
  [Date.prototype, 'toLocaleTimeString', 0],
  [Number.prototype, 'toLocaleString', 0],
  [String.prototype, 'toLocaleUpperCase', 0],
  [String.prototype, 'toLocaleLowerCase', 0],
  [String.prototype, 'localeCompare', 1],
];

export function acceptAppLanguageCodes(): void {
  const intl = Intl as unknown as Record<string, unknown>;
  for (const name of CONSTRUCTORS) {
    const original = intl[name];
    // Some phones ship without a few of these; callers already handle that.
    if (typeof original !== 'function') continue;
    intl[name] = new Proxy(original, {
      apply: (target, self, args) => Reflect.apply(target, self, fixed(args, 0)),
      construct: (target, args, newTarget) => Reflect.construct(target, fixed(args, 0), newTarget),
    });
  }

  for (const [prototype, name, index] of METHODS) {
    const original = Object.getOwnPropertyDescriptor(prototype, name);
    if (typeof original?.value !== 'function') continue;
    const native = original.value as (...args: unknown[]) => unknown;
    Object.defineProperty(prototype, name, {
      ...original,
      value(this: unknown, ...args: unknown[]) {
        return native.apply(this, fixed(args, index));
      },
    });
  }
}

/** The same arguments, with the language at `index` spelled the way Intl wants. */
function fixed(args: unknown[], index: number): unknown[] {
  if (args[index] === undefined) return args;
  const copy = args.slice();
  copy[index] = withHyphens(copy[index]);
  return copy;
}

acceptAppLanguageCodes();
