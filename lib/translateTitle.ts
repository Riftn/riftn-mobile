import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../services/supabase';
import { useLanguage } from '../contexts/LanguageContext';
import type { Lang } from './i18n';

/**
 * Post titles in the viewer's language, like the site and the phone app.
 *
 * Web and the phone app translate posts on their own, so a Turkish post reads
 * in English there. The TV used to show the raw title, which made the same
 * post look "auto-translated to Turkish" on the TV. Titles go through the same
 * `translate-text` function (public text only), cached in memory and on disk
 * so a rail redraw never asks twice.
 */

const STORE_KEY = 'riftn.tv.titleTranslations.v1';
const MAX_ENTRIES = 400;
const MAX_PARALLEL = 3;

const cache = new Map<string, string>();
const inFlight = new Map<string, Promise<string>>();
const waiting: (() => void)[] = [];
let running = 0;
let loaded: Promise<void> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

/** True when a title could be in another language than `lang`. */
export function needsTranslation(text: string, lang: Lang): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return false;
  if (!/\p{L}/u.test(trimmed)) return false;
  // Plain ASCII is almost always English already; skip the call for English
  // readers. Turkish, Arabic and the rest carry letters outside ASCII.
  if (lang === 'en' && /^[\x00-\x7F]*$/.test(trimmed)) return false;
  return true;
}

function keyFor(text: string, lang: Lang) {
  return `${lang}::${text}`;
}

function load(): Promise<void> {
  if (!loaded) {
    loaded = AsyncStorage.getItem(STORE_KEY)
      .then((raw) => {
        if (!raw) return;
        const entries = JSON.parse(raw) as [string, string][];
        if (!Array.isArray(entries)) return;
        for (const [k, v] of entries.slice(-MAX_ENTRIES)) {
          if (typeof k === 'string' && typeof v === 'string') cache.set(k, v);
        }
      })
      .catch(() => undefined);
  }
  return loaded;
}

function remember(key: string, value: string) {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    AsyncStorage.setItem(STORE_KEY, JSON.stringify([...cache.entries()])).catch(() => undefined);
  }, 2000);
}

async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  running += 1;
  try {
    return await work();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
}

export async function translateTitle(text: string, lang: Lang): Promise<string> {
  if (!needsTranslation(text, lang)) return text;
  await load();
  const key = keyFor(text, lang);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const existing = inFlight.get(key);
  if (existing) return existing;

  const request = slot(async () => {
    const { data, error } = await supabase.functions.invoke('translate-text', {
      body: { text, targetLang: lang, sourceLang: 'auto', public: true },
    });
    if (error) throw error;
    const out = typeof data?.translatedText === 'string' ? data.translatedText.trim() : '';
    // One line in, one line out: a title never turns into a paragraph.
    const result = out && !out.includes('\n') && out.length <= text.length * 4 + 40 ? out : text;
    remember(key, result);
    return result;
  }).finally(() => inFlight.delete(key));

  inFlight.set(key, request);
  return request;
}

/** The title in the app language; shows the original until the answer lands. */
export function useTranslatedTitle(text: string, enabled = true): string {
  const { lang } = useLanguage();
  const [shown, setShown] = useState(() => cache.get(keyFor(text, lang)) ?? text);

  useEffect(() => {
    let cancelled = false;
    setShown(cache.get(keyFor(text, lang)) ?? text);
    if (!enabled || !needsTranslation(text, lang)) return;
    translateTitle(text, lang)
      .then((out) => !cancelled && setShown(out))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [text, lang, enabled]);

  return enabled ? shown : text;
}
