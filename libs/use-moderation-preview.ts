import { supabase } from '../services/supabase';
import { useState } from 'react';

interface ModerationChecks {
  rpc(name: 'community_automod_banned', params: { _text: string; _words: string[] }): PromiseLike<{ data: string | null; error: unknown }>;
  rpc(name: 'community_automod_has_link', params: { _text: string }): PromiseLike<{ data: boolean | null; error: unknown }>;
}
const checksApi = supabase as unknown as ModerationChecks;

const labels = {
  en: ['Test words and links', 'Sample message · never posted', 'No word or link matched', 'Matched word', 'Blocked link', 'Check failed. Try again.'],
  es: ['Probar palabras y enlaces', 'Mensaje de prueba sin publicar', 'Sin coincidencias', 'Palabra encontrada', 'Enlace bloqueado', 'Error al comprobar. Inténtalo de nuevo.'],
  fr: ['Tester les mots et les liens', 'Message de test sans publication', 'Aucun mot ou lien détecté', 'Mot détecté', 'Lien bloqué', 'Échec du test. Réessayez.'],
  nl: ['Woorden en links testen', 'Testbericht zonder publicatie', 'Geen woord of link gevonden', 'Gevonden woord', 'Geblokkeerde link', 'Test mislukt. Probeer opnieuw.'],
  tr: ['Kelimeleri ve bağlantıları dene', 'Yayımlanmayan örnek mesaj', 'Eşleşme yok', 'Eşleşen kelime', 'Engellenen bağlantı', 'Test başarısız. Tekrar deneyin.'],
  ar: ['اختبار الكلمات والروابط', 'رسالة تجريبية لن تُنشر', 'لا توجد مطابقة', 'كلمة مطابقة', 'رابط محظور', 'فشل الاختبار. حاول مجددًا.'],
};

export function useModerationPreview(room: string, language: string, words: string[], blockLinks: boolean) {
  const code = (language || 'en').toLowerCase().split(/[-_]/)[0];
  const [test, placeholder, clear, matched, link, failed] =
    Object.prototype.hasOwnProperty.call(labels, code) ? labels[code as keyof typeof labels] : labels.en;
  const [input, setInput] = useState({ room, text: '' });
  const sample = input.room === room ? input.text : '';
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ rules: string; label: string } | null>(null);
  const rules = JSON.stringify([room, language, sample, words, blockLinks]);
  const run = async () => {
    if (busy || !sample.trim()) return;
    setBusy(true);
    setResult(null);
    try {
      // Only run the same read-only predicates used by the message trigger.
      const checks: string[] = [];
      if (words.length) {
        const { data, error } = await checksApi.rpc('community_automod_banned', { _text: sample, _words: words });
        if (error) throw error;
        if (data) checks.push(matched + ' · ' + String(data));
      }
      if (blockLinks) {
        const { data, error } = await checksApi.rpc('community_automod_has_link', { _text: sample });
        if (error) throw error;
        if (data) checks.push(link);
      }
      setResult({ rules, label: checks.join(' / ') || clear });
    } catch {
      setResult({ rules, label: failed });
    } finally {
      setBusy(false);
    }
  };
  return {
    test, placeholder, sample, busy, run, disabled: busy || !sample.trim() || (!words.length && !blockLinks),
    change: (text: string) => setInput({ room, text }),
    label: result?.rules === rules ? result.label : '',
  };
}
