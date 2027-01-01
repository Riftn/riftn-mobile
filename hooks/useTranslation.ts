import { useTranslation as _useCopy } from 'react-i18next';
import { useCallback, useRef, useMemo, useEffect, useState, useSyncExternalStore } from 'react';
import { translateArticleLines, translateLongPost } from '../libs/article-translation';
import { hasTranslation, translateText, getUserLanguage } from '../services/translation.service';
import { normalizeLanguageCode } from '../i18n/language-code';
import { autoTranslateEnabled, noteAutoOriginalTap, resetAutoOriginalStreak, subscribeAutoTranslate } from '../libs/auto-translate-setting';
import { ensureAiConsent, hasAiConsent } from '../libs/ai-consent';
import { AUTO_RETRY_WAITS, queueAutoTranslate } from '../libs/auto-translate-queue';
import { takeAutoTranslateSlot } from '../libs/auto-translate-budget';
import { chatLineIsForeign } from '../libs/chat-language-hint';
import { getReadLanguages, guessTextLanguage, isOwnLanguage, isReadLanguage, subscribeReadLanguages } from '../libs/read-languages';
import { toastLoading, toastSuccess, toastError, dismissToast } from '../libs';
import { useRecyclingState } from './useCellState';

interface UseTranslationResult {
  isTranslated: boolean;
  translatedTexts: Record<string, string>;
  isLoading: boolean;
  handleTranslate: () => void;
  handleShowOriginal: () => void;
  /** Translate without toasts, for text that follows another control (a post's poll). */
  handleTranslateSilently: () => void;
  /** Back to the original without counting as a reader's "See original" tap. */
  handleShowOriginalSilently: () => void;
  shouldShow: boolean;
  sourceLang: string | null;
  /** The language the text is in as far as it is known, also on short text (Translate offer, "Don't translate"). */
  textLang: string | null;
}

// Matches web (MIN_TEXT_LENGTH_FOR_TRANSLATION), so the same post offers the
// same button on both platforms. Emoji are stripped before this is measured,
// so an emoji-only post still counts as empty and gets no button.
const MIN_TRANSLATABLE_LENGTH = 1;

// Auto-translate leaves unlabelled Latin text under 15 characters alone, since a
// word or two cannot be told apart from the reader's own language.
//
// Live chat goes further. Chat is slang, names and in-jokes ("hiya bashmo
// bro"), and the translator turns those into a confident sentence nobody wrote
// ("its basmati my friend"), shown in place of what the sender typed. So a
// Latin-script chat line translates itself only when its own words say which
// language it is in ("bom dia galera", see libs/chat-language-hint) and that is
// not the reader's. Scripts that identify themselves on sight (Arabic,
// Cyrillic, kana, hangul...) are auto-translated once they have a few letters.
const MIN_AUTO_LENGTH = 15;
const MIN_CHAT_AUTO_LETTERS = 4;

// One shared empty result, so a reset hands back the same object every time.
const NO_TEXTS: Record<string, string> = {};

const EMOJI_REGEX = /[\p{Emoji_Presentation}\p{Extended_Pictographic}\u200d\ufe0f]/gu;
function stripEmojis(text: string): string {
  return text.replace(EMOJI_REGEX, '').replace(/\s+/g, ' ').trim();
}

/**
 * Hook for translation of one or more text fields.
 *
 * Public content translates itself: the reader who cannot read the post is the
 * failure this removes, and asking them to press a button in a language they do
 * not read to find out what the post says is not much of an offer. Web has
 * worked this way since the auto-translate rollout; this brings the app in line.
 *
 * @param texts - Record of key→original text (e.g. { title: "Hola", description: "Mundo" })
 * @param detectedLanguage - ISO 639-1 code from the backend (e.g. "es"), or "und"/undefined when unknown
 * @param auto - Translate without being asked. Public content should; private
 *   content must not. Translating sends the body to a third party, and the free
 *   tier is MyMemory — a SHARED translation memory, which is why an unrelated
 *   segment somebody else once submitted can come back out of it. A reader
 *   choosing to translate one message accepts that; doing it silently to every
 *   message they receive does not, and a direct message is not ours to upload
 *   on their behalf.
 * @param isPublic - The text is already public (a post, a comment on one, a
 *   bio). Only then may the request reach providers that train on their input;
 *   left false, the edge function keeps it away from them.
 *
 * @param resetKey - Which post the texts belong to, for a list that reuses one
 *   card for another post. When it changes, everything this hook holds starts
 *   over, and an answer still out for the previous post is dropped. Callers
 *   that never swap posts leave it out.
 *
 * Pass auto='chat' for public live chat, where lines are too short for the
 * post length floor.
 */
export function useTranslation(
  texts: Record<string, string>,
  detectedLanguage?: string | null,
  auto: boolean | 'chat' | 'topic' = true,
  isPublic: boolean = false,
  resetKey?: string,
  { showSuccessToast = true }: { showSuccessToast?: boolean } = {},
): UseTranslationResult {
  // One i18n subscription per card or chat line, not two.
  const { t: _copy, i18n } = _useCopy();
  const isChat = auto === 'chat';
  const targetLang = useMemo(() => getUserLanguage(), [i18n.language]);
  const autoEnabled = useSyncExternalStore(subscribeAutoTranslate, autoTranslateEnabled);
  const readLanguages = useSyncExternalStore(subscribeReadLanguages, getReadLanguages);
  const combinedText = useMemo(() => JSON.stringify(texts), [texts]);
  const translationKey = `${combinedText}::${targetLang}`;
  // Whether a request is out, tracked in a ref rather than read off `isLoading`.
  // The state value is a snapshot of the render the callback was created in, so
  // guarding on it would reject any second call made before React re-renders —
  // including the one auto-translate makes when the reader's language resolves
  // a beat after mount.
  const inFlightRef = useRef(false);
  const isTranslatedRef = useRef(false);
  // Whether the translation on screen came without being asked (auto-translate).
  const shownByAutoRef = useRef(false);
  // The (text, language) auto-translate last ran for; see the effect below.
  const autoDoneRef = useRef<string | null>(null);

  // Bumped whenever an answer stops belonging to this text: a card handed
  // another post, or unmount. A request remembers the value it started under
  // and writes nothing once it has moved on. A mounted flag is not enough, as
  // a recycled card stays mounted while it shows the next post.
  const genRef = useRef(0);
  const onReset = () => {
    genRef.current += 1;
    inFlightRef.current = false;
    isTranslatedRef.current = false;
    autoDoneRef.current = null;
  };
  // Reset in the same render as resetKey changes, so the next post never
  // paints with this one's translation.
  const [isTranslated, setIsTranslated] = useRecyclingState(false, [resetKey, translationKey], onReset);
  const [translatedTexts, setTranslatedTexts] = useRecyclingState<Record<string, string>>(NO_TEXTS, [resetKey, translationKey]);
  const [isLoading, setIsLoading] = useRecyclingState(false, [resetKey, translationKey]);
  // The source language as the server reported it, for posts the backend never
  // labelled. Without this an auto-translated legacy post would show no control
  // at all, leaving the reader no way back to the original.
  const [resolvedLang, setResolvedLang] = useRecyclingState<string | null>(null, [resetKey, translationKey]);
  useEffect(() => () => {
    genRef.current += 1;
  }, []);

  // The memos below key on this string, not on `texts`: a caller that builds
  // the object inline would otherwise redo every unicode regex pass and the
  // language guess on each render of its row.
  const joinedText = Object.values(texts).join(' ');
  const hasEnoughText = useMemo(
    () => stripEmojis(joinedText).length >= MIN_TRANSLATABLE_LENGTH,
    [joinedText],
  );

  // Two unicode regex passes over the caption; per caption, not per render.
  const combinedProse = useMemo(
    () => joinedText.replace(/https?:\/\/\S+|[@#$]\S+/g, '').replace(/[^\p{L}]/gu, ''),
    [joinedText],
  );
  const reliableBackendLang = combinedProse.length >= 60 && detectedLanguage !== 'und' ? detectedLanguage : null;
  const knownLang = resolvedLang || reliableBackendLang;
  const guessedLang = useMemo(() => guessTextLanguage(joinedText), [joinedText]);
  const textLang = resolvedLang || reliableBackendLang || guessedLang || null;
  // Auto-translate leaves "Languages I read" as written. The backend's label
  // counts here even on short text: a wrong skip only leaves Translate to tap.
  const skipLang = textLang || (detectedLanguage && detectedLanguage !== 'und' ? detectedLanguage : null);

  // Shown once there is a translation to toggle, or once we know the post is in
  // a language the reader did not pick. `isTranslated` is checked first because
  // auto-translate can get there on a post the backend never labelled.
  // Text the device can already read as the reader's own language (its script,
  // or its small words) offers no Translate either, labelled or not.
  const ownGuess = (!knownLang || knownLang === 'und') && isOwnLanguage(guessedLang, targetLang);
  const shouldShow =
    hasEnoughText &&
    (isTranslated || translatedTexts !== NO_TEXTS ||
      (!ownGuess && (!knownLang || knownLang === 'und' || normalizeLanguageCode(knownLang) !== normalizeLanguageCode(targetLang))));

  /**
   * @param silent - auto-translation, which the reader did not ask for and must
   *   not be narrated at them: no toasts, and no "Translating…" on a card they
   *   were only scrolling past.
   */
  const runTranslate = useCallback(
    // Resolves to false when the request failed and may be tried again.
    async (silent: boolean): Promise<void | false> => {
      if (inFlightRef.current || isTranslatedRef.current || (silent && texts.article)) return;
      const gen = genRef.current;
      // A tap asks for permission to use third-party AI (App Store build);
      // auto-translate never asks and only runs once it has been given.
      if (!hasAiConsent()) {
        if (silent || !(await ensureAiConsent())) return;
        if (gen !== genRef.current || inFlightRef.current || isTranslatedRef.current) return;
      }
      const current = () => gen === genRef.current;
      inFlightRef.current = true;
      shownByAutoRef.current = silent;
      if (!silent) setIsLoading(true);

      const toastId = silent ? null : toastLoading(_copy("copy.f21771ab7856", { defaultValue: "Translating…" }));
      try {
        // "und" is the backend saying it could not tell, not a language. Passed
        // through it becomes a `und|tr` language pair at the provider, which
        // MyMemory answers with a segment out of its shared memory rather than
        // an error — a stranger's sentence, rendered as this post's translation.
        const source = reliableBackendLang || 'auto';
        const entries = Object.entries(texts).filter(([, v]) => v && v.trim().length > 0);
        const settled = await Promise.allSettled(
          entries.map(async ([key, text]) => {
            const translate = (batch: string) => translateText(batch, targetLang, key === 'article' ? 'auto' : source, {
              isPublic,
              ...(key === 'article' && { article: true }),
              ...(isChat && { isChat: true, manualChat: !silent }),
              ...(!isChat && !silent && { retryUntranslated: true }),
            });
            const result = key === 'article'
              ? await translateArticleLines(text, batch => {
                  if (!current()) throw new Error('Article changed');
                  return translate(batch);
                })
              : !silent && !isChat && text.length > 6000
                ? await translateLongPost(text, part => {
                    if (!current()) throw new Error('Post changed');
                    return translate(part);
                  })
                : await translate(text);
            return [key, result] as const;
          }),
        );
        const results = settled.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
        const partialFailure = results.length !== entries.length;
        if (!results.length) throw new Error('Translation unavailable');

        const translations = Object.fromEntries(
          [...entries, ...results.map(([key, result]) => [key, result.translatedText] as const)],
        );
        // The server returns the body untouched when it is already in the
        // target language. Flipping to the translated state on that would put a
        // "Show original" control on a change that never happened — on a feed
        // whose posts match the reader's language, which is most of them, every
        // post would look translated and none of them would be.
        const changedSomething = results.some(([, result]) => !result.sameLanguage);
        const detected = results.find(([, result]) => result.sourceLang)?.[1].sourceLang ?? null;

        // The generation check guards the state writes only. Resolving the
        // toast has to happen either way: a reader who scrolls on while the
        // request is out would otherwise be left with a "Translating…" toast
        // that never clears.
        const named = !!detected && !['auto', 'und', 'unknown'].includes(normalizeLanguageCode(detected));
        if (named && current()) setResolvedLang(detected);
        // Every part came back unchanged (already in the reader's language, or
        // nothing a translator would change): remember that, so the card stops
        // offering Translate for it.
        else if (results.every(([, result]) => result.sameLanguage) && current()) setResolvedLang(targetLang);
        // A language on "Languages I read" stays as written unless asked.
        // Nor is text already in the reader's own language ever reworded.
        if (silent && (isReadLanguage(detected || skipLang) || isOwnLanguage(detected || skipLang, targetLang))) return;

        if (!changedSomething) {
          // A settled answer, not a failure. Nothing to show and nothing to
          // apologise for — but say so when the reader asked, or the button
          // looks broken.
          if (toastId !== null) {
            dismissToast(toastId);
            const noTranslation = results.every(([, result]) => result.untranslated);
            if (partialFailure || (isChat && noTranslation)) toastError(_copy("copy.b9725da1e57f", { defaultValue: "Translation failed. Try again." }));
            else if (noTranslation) toastError(_copy("copy.noTranslationFound", { defaultValue: "Couldn't translate this one. It may be slang or a name." }));
            else toastSuccess(_copy("copy.caac88c81c38", { defaultValue: "Already in your language" }));
          }
          return;
        }

        if (current()) {
          setTranslatedTexts(translations);
          isTranslatedRef.current = true;
          setIsTranslated(true);
        }
        if (toastId !== null) {
          dismissToast(toastId);
          if (partialFailure) toastError(_copy("copy.31198ffcdcba", { defaultValue: "Some text could not be translated." }));
          else if (showSuccessToast) toastSuccess(_copy("copy.bfd4303ae4e5", { defaultValue: "Post translated" }));
        }
      } catch {
        if (toastId !== null) {
          dismissToast(toastId);
          toastError(_copy("copy.b9725da1e57f", { defaultValue: "Translation failed. Try again." }));
        }
        return false;
      } finally {
        // After a reset the flag already belongs to the next post's request.
        if (current()) {
          inFlightRef.current = false;
          if (!silent) setIsLoading(false);
        }
      }
    },
    [texts, reliableBackendLang, targetLang, isPublic, isChat, showSuccessToast, _copy, skipLang],
  );

  const handleTranslate = useCallback(() => {
    resetAutoOriginalStreak();
    shownByAutoRef.current = false;
    if (translatedTexts !== NO_TEXTS) {
      isTranslatedRef.current = true;
      setIsTranslated(true);
      return;
    }
    void runTranslate(false);
  }, [runTranslate, translatedTexts, setIsTranslated]);

  const handleTranslateSilently = useCallback(() => {
    if (translatedTexts !== NO_TEXTS) {
      isTranslatedRef.current = true;
      setIsTranslated(true);
      return;
    }
    void runTranslate(true);
  }, [runTranslate, translatedTexts, setIsTranslated]);

  const revertToOriginal = useCallback(() => {
    genRef.current += 1;
    inFlightRef.current = false;
    autoDoneRef.current = translationKey;
    isTranslatedRef.current = false;
    setIsTranslated(false);
    setIsLoading(false);
  }, [translationKey]);

  // A tap on "See original". Undoing auto-translate on two posts in a row
  // offers the off switch.
  const handleShowOriginal = useCallback(() => {
    if (isTranslatedRef.current && shownByAutoRef.current && noteAutoOriginalTap()) {
      // Loaded on first use: the toast pulls in UI the hook itself doesn't need.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('../components/ui/AutoTranslateOffToast').showAutoTranslateOffToast();
    }
    shownByAutoRef.current = false;
    revertToOriginal();
  }, [revertToOriginal]);

  // Auto-translate.
  //
  // Deferred, never immediate: the work is queued behind the interactions in
  // flight and run a few at a time (see queueAutoTranslate). The reader gets
  // the feed first and the translation a moment later, instead of the feed
  // waiting behind a burst of translate calls nobody asked for.
  //
  // Fires once per (text, language) rather than per render, and a reader who
  // has pressed "show original" is not overridden. A queued job is only marked
  // done when it starts, so cancelling a wait does not lose the translation.
  const [retry, setRetry] = useState(0);
  const failsRef = useRef({ key: '', count: 0 });
  const retryTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(retryTimerRef.current), [translationKey]);
  const runRef = useRef(runTranslate);
  useEffect(() => {
    runRef.current = runTranslate;
  }, [runTranslate]);

  useEffect(() => {
    if (!auto || texts.article) return;
    if (!autoEnabled) return;
    if (!hasEnoughText) return;
    // Nothing to do when the backend has already labelled the post as being in
    // the reader's language. The edge function would answer `sameLanguage` to
    // the same effect, but not asking is cheaper than being told — and on a
    // feed whose majority language matches the reader, this is most of it.
    if (reliableBackendLang && normalizeLanguageCode(reliableBackendLang) === normalizeLanguageCode(targetLang)) return;
    const tooShort = auto === 'chat'
      ? combinedProse.length < MIN_CHAT_AUTO_LETTERS
      : Object.values(texts).join(' ').trim().length < MIN_AUTO_LENGTH;
    if (auto !== 'topic' && !reliableBackendLang && tooShort && /^[\p{Script=Latin}]*$/u.test(combinedProse)) return;
    // A Latin-script chat line translates itself only when its own words say
    // it is in another language than the reader's ("bom dia galera"); slang and
    // names stay as typed. See libs/chat-language-hint.
    if (
      auto === 'chat'
      && /^[\p{Script=Latin}]*$/u.test(combinedProse)
      && !(reliableBackendLang && normalizeLanguageCode(reliableBackendLang) !== normalizeLanguageCode(targetLang))
      && !chatLineIsForeign(Object.values(texts).join(' '), targetLang)
    ) return;

    const key = translationKey;
    if (autoDoneRef.current === key) return;
    // Written in a language the reader reads: leave it. Not marked done, so
    // taking the language off the list translates it.
    if (readLanguages.length && isReadLanguage(skipLang)) return;
    // Plainly in the reader's own language (Turkish for a Turkish reader):
    // leave it exactly as written. Sending it only invites a rewording.
    if (isOwnLanguage(skipLang, targetLang)) {
      autoDoneRef.current = key;
      return;
    }

    // Already on the phone: no request, so no wait and no turn taken.
    const lines = Object.values(texts).filter((line) => line?.trim());
    if (lines.every((line) => hasTranslation(line, targetLang, { isPublic, isChat }))) {
      autoDoneRef.current = key;
      void runRef.current(true);
      return;
    }

    return queueAutoTranslate(() => {
      if (autoDoneRef.current === key || !autoTranslateEnabled()) return Promise.resolve();
      if (failsRef.current.key !== key) failsRef.current = { key, count: 0 };
      // Hourly per-device cap on unasked-for translations (libs/auto-translate-budget).
      if (!failsRef.current.count && !takeAutoTranslateSlot(Date.now(), isChat)) return Promise.resolve();
      autoDoneRef.current = key;
      return runRef.current(true).then((done) => {
        // One failed request used to leave the line as written for good.
        if (done !== false || autoDoneRef.current !== key || failsRef.current.key !== key) return;
        const wait = AUTO_RETRY_WAITS[failsRef.current.count];
        if (!wait) return;
        failsRef.current.count += 1;
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = setTimeout(() => {
          if (autoDoneRef.current !== key) return;
          autoDoneRef.current = null;
          setRetry((n) => n + 1);
        }, wait);
      });
    }, isChat);
  }, [translationKey, targetLang, hasEnoughText, auto, autoEnabled, reliableBackendLang, combinedProse, resetKey, readLanguages, skipLang, isChat, isPublic, retry]);

  // "Don't translate <language>" (or the settings list) took this text's
  // language: lines on screen in it go back to the original at once.
  useEffect(() => {
    if (isTranslatedRef.current && isReadLanguage(textLang)) revertToOriginal();
    // Only a change to the list should undo a translation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readLanguages]);

  return { isTranslated, translatedTexts, isLoading, handleTranslate, handleShowOriginal, handleTranslateSilently, handleShowOriginalSilently: revertToOriginal, shouldShow, sourceLang: combinedProse.length >= 60 ? knownLang || null : null, textLang };
}
