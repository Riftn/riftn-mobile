/**
 * Tells the account which language this reader uses. Renders nothing.
 *
 * Pushes are written on the server, which has no phone to ask, so it writes
 * them in the account's `preferredLanguage`. This keeps that field on the
 * language the app is showing: once on sign-in when the two differ (after the
 * launch language has loaded), and again whenever the reader picks another
 * one. The web only writes it on a pick, so the phone's language wins.
 *
 * Each account also keeps its own language on this phone: switching to another
 * account brings back the one that account was last read in.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { chooseLanguage, isLanguageReady, languageReady, SUPPORTED_LANGUAGES } from '../../i18n';
import { storage } from '../../libs/storage';
import { useAuthState, useUser } from '../../context/AuthContext';
import { AuthService } from '../../services/auth.service';

const ownLanguageKey = (address: string) => `account-language:${address}`;
const isShipped = (code?: string) => !!code && SUPPORTED_LANGUAGES.some((l) => l.code === code);

export default function AccountLanguageSync() {
  const { i18n } = useTranslation();
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const address = (user?.walletAddress || user?.address || '').toLowerCase();
  const saved = (user as { preferredLanguage?: string } | null)?.preferredLanguage;
  const language = (i18n.language || 'en').toLowerCase().split('-')[0];
  // What was last sent, per account, so a stale `user` does not resend it.
  const sent = useRef<string | null>(null);
  // At launch the app shows English for a moment while the reader's language
  // loads. Reporting that placeholder flipped a Turkish account's pushes to
  // English on every launch, so nothing is sent until the language settles.
  const [ready, setReady] = useState(isLanguageReady);
  useEffect(() => {
    if (ready) return;
    let live = true;
    void languageReady.then(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, [ready]);

  // The account and language of the last look, and the account whose own
  // language is still loading. Nothing is written for it until that lands.
  const last = useRef<{ address: string; code: string } | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);
  const code = i18n.language || 'en';
  useEffect(() => {
    if (!ready || !isSignedIn || !address || restoring === address) return;
    const before = last.current;
    last.current = { address, code };
    if (before?.address === address) {
      if (before.code !== code) storage.set(ownLanguageKey(address), code);
      return;
    }
    const own = storage.getString(ownLanguageKey(address)) ?? (before ? saved : undefined);
    if (!own || !isShipped(own)) {
      storage.set(ownLanguageKey(address), code);
      return;
    }
    if (own === code) return;
    setRestoring(address);
    last.current = { address, code: own };
    void chooseLanguage(own).then(({ ok }) => {
      // Offline: the account keeps its language for the next switch.
      if (!ok) last.current = { address, code };
    }).finally(() => setRestoring((now) => (now === address ? null : now)));
  }, [ready, isSignedIn, address, saved, code, restoring]);

  useEffect(() => {
    if (!ready || !isSignedIn || !address || restoring || !/^[a-z]{2,3}$/.test(language)) return;
    const key = `${address}:${language}`;
    if (saved === language || sent.current === key) return;
    sent.current = key;
    AuthService.updateProfile({ preferredLanguage: language }).catch(() => {
      // Pushes stay in the last saved language; try again on the next change.
      if (sent.current === key) sent.current = null;
    });
  }, [ready, isSignedIn, address, saved, language, restoring]);

  return null;
}
