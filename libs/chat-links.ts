/**
 * Chat link detection
 * ===================
 * Finds the URLs inside a message so the bubble can render them as something
 * you can tap. Mobile had no such pass at all: a link arrived as dead text and
 * the only way to follow it was to select and copy it by hand.
 *
 * The web app runs the same matcher (`URL_WITH_BOUNDARY_REGEX` in
 * `src/components/app/TranslatableText.tsx`) — keep the two in step, because a
 * link written on one client is read on the other, and a message that is
 * tappable on the web and dead on the phone reads as a broken app rather than
 * as two implementations.
 *
 * Riftn's own links are not this module's problem: `dehub-links.ts` matches
 * those first and the bubble renders them as a card.
 */

import { splitEnsName } from './ens-names';

const CC_TLDS = 'ac|ad|ae|af|ag|al|am|ao|aq|ar|as|at|au|aw|ax|az|ba|bb|bd|be|bf|bg|bh|bi|bj|bm|bn|bo|br|bs|bt|bw|by|bz|ca|cd|cf|cg|ch|ci|ck|cl|cm|cn|co|cr|cu|cv|cw|cx|cy|cz|de|dj|dk|dm|do|dz|ec|ee|eg|er|es|et|fi|fj|fk|fm|fo|fr|ga|gd|ge|gf|gg|gh|gi|gl|gm|gn|gp|gq|gr|gs|gt|gu|gw|gy|hk|hm|hn|hr|ht|hu|id|ie|il|im|in|io|iq|ir|is|it|je|jm|jo|jp|ke|kg|kh|ki|km|kn|kp|kr|kw|ky|kz|la|lb|lc|li|lk|lr|ls|lt|lu|lv|ly|ma|mc|md|me|mg|mh|mk|ml|mm|mn|mo|mp|mq|mr|ms|mt|mu|mv|mw|mx|my|mz|na|nc|ne|nf|ng|ni|nl|no|np|nr|nu|nz|om|pa|pe|pf|pg|ph|pk|pl|pm|pn|pr|ps|pt|pw|py|qa|re|ro|rs|ru|rw|sa|sb|sc|sd|se|sg|sh|si|sk|sl|sm|sn|so|sr|ss|st|sv|sx|sy|sz|tc|td|tf|tg|th|tj|tk|tl|tm|tn|to|tr|tt|tv|tw|tz|ua|ug|us|uy|uz|va|vc|ve|vg|vi|vn|vu|wf|ws|ye|za|zm|zw';
const GENERIC_TLDS = 'com|org|net|info|biz|xyz|app|dev|ai|io|cc|gg|me|tv|ly|fm|sh|digital|store|online|site|tech|world|club|live|space|art|design|social|link|page|one|pro|media|studio|agency|blog|shop|network|land|zone|fund|games|gaming|vc|nft|crypto|dao|eth|web3|defi|music|video|news|chat|cloud|data|host|email|money|bank|pay|finance|trade|market|exchange|casino|bet|poker|win|lol|wtf|meme|cool|guru|ninja|expert|solutions|services|systems|technology|software|computer|science|education|academy|school|university|institute|training|health|medical|dental|fitness|yoga|beauty|fashion|style|clothing|shoes|jewelry|luxury|estate|property|house|apartments|construction|auto|car|bike|travel|flights|holiday|tours|hotel|restaurant|food|pizza|coffee|bar|pub|wine|beer|recipes|photography|photo|camera|gallery|graphics|ink|tattoo|wedding|events|party|flowers|gifts|toys|baby|kids|family|pets|dog|cat|vet|garden|green|eco|solar|energy|organic|farm|legal|law|attorney|consulting|accountant|tax|insurance|loans|credit|investments|capital|ventures|partners|associates|group|team|community|foundation|charity|church|bible|faith|domains|website|web|blog|forum|wiki|directory|guide|tips|how|reviews|best|top|cheap|discount|sale|deals|coupons|free|plus|vip|gold|black|blue|red|pink|green|orange|theater|movie|film|show|radio|audio|stream|tube|band|rocks|dance|dj|actor|place|city|town|country|earth|world|global|international|company|business|corp|inc|ltd|enterprises|holdings|industries|works|careers|jobs|hire|run|fit|life|love|date|singles|camp|center|care|support|help|repair|direct|express|delivery|supply|tools|parts|equipment|kitchen|house|furniture|lighting|glass|flooring|tiles|build|builders|contractors|plumbing|heating|cleaning|security|cctv|codes|dev|engineer|hacker|geek|tech|digital|cyber|net|systems|app|cloud|host|storage|server|mobile|phone|computer|monitor|watch|today|now|news|report|press|media|social|pics|photos|video|click|download|online|email|chat|games|play|game|poker|bet|casino|win|lol|fail|wtf|meme|cool|fun|sexy|xxx|adult|porn|sucks|gripe|icu|rest|cafe|pub|bar|bio|ceo|voting|democrat|republican|forex|trading|rip|memorial|giving|christmas|theater';
const COMMON_TLDS = `${CC_TLDS}|${GENERIC_TLDS}`;

// These patterns are strings, not regex literals, so every backslash has to be
// written twice: a template literal eats a lone one, turning `\.` into a dot
// that matches any character and `\b` into the letter b. That is not a style
// point — with single backslashes this matcher demanded a literal "b" after the
// TLD (so it linked almost nothing) while `(?:\.[…]+)*` became `(?:.[…]+)*`,
// which backtracks catastrophically and crashed Chat on a long message.

// A link has to start at a word boundary, otherwise the tail of a longer token
// ("...see attachment.zip") matches on its own.
// `*` so a link inside **bold** is still a link.
const URL_BOUNDARY_SRC = `(?:^|\\s|[\\(\\[<"'*])`;

// TLD-restricted, so a filename ("clip.mp4", "photo.png") is not mistaken for a
// host. Dots are allowed inside the hostname so subdomains survive.
const TLD_URL_CORE_SRC = `(?:https?:\\/\\/)?(?:www\\.)?[-a-zA-Z0-9@:%_+~#=]+(?:\\.[-a-zA-Z0-9@:%_+~#=]+)*\\.(?:${COMMON_TLDS})(?:\\.[a-zA-Z]{2,3})?\\b(?:[-a-zA-Z0-9()@:%_+.~#?&\\/=]*)`;

// A `www.` prefix means a link whatever the TLD is.
const WWW_URL_CORE_SRC = `(?:https?:\\/\\/)?www\\.[-a-zA-Z0-9@:%_+~#=]+(?:\\.[-a-zA-Z0-9@:%_+~#=]+)*\\.[a-zA-Z]{2,63}\\b(?:[-a-zA-Z0-9()@:%_+.~#?&\\/=]*)`;

const URL_CORE_SRC = `(?:${WWW_URL_CORE_SRC})|(?:${TLD_URL_CORE_SRC})`;
const URL_WITH_BOUNDARY_SRC = `(?:${URL_BOUNDARY_SRC})(?:${URL_CORE_SRC})`;

const LEADING_BOUNDARY_REGEX = /^[\s(\[<"'*]+/;

export type ChatTextToken =
  /** Plain text, rendered as-is. */
  | { type: 'text'; value: string }
  /** A link: `value` is what the sender typed, `url` is what to open. */
  | { type: 'link'; value: string; url: string; asText?: boolean; ens?: string };

/**
 * The longest word the matcher is allowed to look at.
 *
 * Hermes backtracks on a fixed-size stack, so one oversized run of link
 * characters — a base64 blob, a signature, a wall of text with no spaces —
 * exhausts it and `exec` throws `RangeError: Maximum regex stack depth
 * reached`. That threw out of render and took the whole Chat screen with it.
 * Nothing past this length is a link anyone would tap, so it stays plain text.
 */
const MAX_LINKABLE_WORD_LENGTH = 512;

// Built once, on first use. The pattern carries every TLD above, and compiling
// it again for each word of each message was most of the cost of this pass.
let urlWithBoundaryRegex: RegExp | null = null;

/** Split a single word into its text and link runs. */
function tokenizeWord(word: string): ChatTextToken[] {
  const tokens: ChatTextToken[] = [];
  const regex = urlWithBoundaryRegex ?? (urlWithBoundaryRegex = new RegExp(URL_WITH_BOUNDARY_SRC, 'gi'));
  // Shared and stateful: start every word from the top, including after a
  // word that threw part-way through.
  regex.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(word)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: word.slice(lastIndex, match.index) });
    }

    // The match swallowed the character in front of the link — give it back, or
    // the space before a link disappears and words run together.
    const leading = match[0].match(LEADING_BOUNDARY_REGEX)?.[0] ?? '';
    const value = match[0].slice(leading.length);
    if (leading) {
      tokens.push({ type: 'text', value: leading });
    }

    tokens.push({
      type: 'link',
      value,
      url: /^https?:\/\//i.test(value) ? value : `https://${value}`,
    });

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < word.length) {
    tokens.push({ type: 'text', value: word.slice(lastIndex) });
  }

  return tokens;
}

/**
 * Split a message into plain-text and link runs.
 *
 * The scan runs one whitespace-separated word at a time. A URL never holds
 * whitespace, so this finds what a whole-message scan would find, but the
 * backtracking depth is bounded by the longest word instead of by the length of
 * the message — see MAX_LINKABLE_WORD_LENGTH for why that matters.
 *
 * Returns a single text token when there is nothing to link, so a caller can
 * render the result unconditionally without a "does this need linkifying" test.
 */
export function tokenizeChatText(text?: string | null): ChatTextToken[] {
  const source = text ?? '';
  if (!source) return [];

  const tokens: ChatTextToken[] = [];
  const pushText = (value: string) => {
    if (!value) return;
    const last = tokens[tokens.length - 1];
    if (last?.type === 'text') {
      last.value += value;
      return;
    }
    tokens.push({ type: 'text', value });
  };

  // The capture group keeps the whitespace runs in the output, so the message
  // is rebuilt exactly as it was written.
  for (const chunk of source.split(/(\s+)/)) {
    if (!chunk) continue;

    // Every link pattern needs a dot (`www.` or `.tld`), so a word without one
    // is plain text and skips the matcher altogether.
    if (chunk.length > MAX_LINKABLE_WORD_LENGTH || /^\s/.test(chunk) || !chunk.includes('.')) {
      pushText(chunk);
      continue;
    }

    let matched: ChatTextToken[];
    try {
      matched = tokenizeWord(chunk);
    } catch {
      // A word the matcher cannot cope with must not cost the whole message.
      pushText(chunk);
      continue;
    }

    for (const token of matched) {
      if (token.type === 'text') {
        pushText(token.value);
        continue;
      }
      // A bare .eth name is a person, not a site: flag it for the name chip and
      // hand any trailing full stop back to the text.
      const ens = /^https?:\/\//i.test(token.value) ? null : splitEnsName(token.value);
      if (ens) {
        tokens.push({ ...token, value: ens.name, url: `https://${ens.name}`, ens: ens.name });
        pushText(ens.rest);
      } else {
        tokens.push(token);
      }
    }
  }

  // `<riftn.com>` is the author asking for the address as text rather than a
  // card (web lib/link-display): the link stays, the brackets go.
  for (let i = 1; i < tokens.length - 1; i++) {
    const before = tokens[i - 1];
    const after = tokens[i + 1];
    if (tokens[i].type !== 'link' || before.type !== 'text' || after.type !== 'text') continue;
    if (!before.value.endsWith('<') || !after.value.startsWith('>')) continue;
    before.value = before.value.slice(0, -1);
    after.value = after.value.slice(1);
    const link = tokens[i] as Extract<ChatTextToken, { type: 'link' }>;
    link.asText = true;
    delete link.ens;
  }
  const kept = tokens.filter((token) => token.type === 'link' || token.value);

  return kept.length > 0 ? kept : [{ type: 'text', value: source }];
}
