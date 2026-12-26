// Same rule as riftn-web supabase/functions/_shared/translator-note.ts; keep both in step.
// A model sometimes signs off a translation with a note about the translation
// itself, set apart under a rule line or wrapped in brackets:
//
//   Şu anda 8:34 akşam saatleri... Sizin ülkenizde ne saat?
//   —
//   *(Eğer sadece saat veya zamanla ilgili bir soruysen, bu şekilde çevrilir.)*
//
// Readers took that last line as part of what the author wrote. The note only
// ever trails the translation, and the author's own text has no such line, so
// cut a trailing rule line (and all after it) or a trailing bracketed line when
// the original has none of its own.
const RULE_LINE = /^\s*(?:[—–―]+|[-_*=~]{1,})\s*$/u;
const BRACKETED_LINE = /^\s*[*_]*\s*[(（\[][^\n]*[)）\]]\s*[*_]*\s*$/u;
const NOTE_LABEL = /^\s*[*_]*\s*(?:note|not|nota|notes?|hinweis|anmerkung|remarque|примечание|ملاحظة|注|注意|참고|หมายเหตุ|catatan|ghi chú|translator'?s? note|çevirmen notu|açıklama)\s*[:：]/iu;

export function stripTranslatorNote(source: string, output: string): string {
  if (typeof output !== 'string' || !output.includes('\n')) return output;
  const sourceLines = source.split('\n');
  const lines = output.replace(/\s+$/u, '').split('\n');

  if (!sourceLines.some((line) => RULE_LINE.test(line))) {
    // First rule line with translation above it: the author wrote none, so
    // everything from there down is the model talking about its work.
    for (let i = 1; i < lines.length; i += 1) {
      if (RULE_LINE.test(lines[i]) && lines.slice(0, i).some((line) => line.trim())) {
        lines.length = i;
        break;
      }
    }
  }

  const trim = () => { while (lines.length && !lines[lines.length - 1].trim()) lines.pop(); };
  trim();
  const kept = () => lines.slice(0, -1).some((line) => line.trim());
  const last = () => lines[lines.length - 1] ?? '';
  if (lines.length > 1 && kept() && BRACKETED_LINE.test(last()) && !sourceLines.some((line) => BRACKETED_LINE.test(line))) {
    lines.pop();
    trim();
  }
  if (lines.length > 1 && kept() && NOTE_LABEL.test(last()) && !sourceLines.some((line) => NOTE_LABEL.test(line))) {
    lines.pop();
    trim();
  }
  while (lines.length > 1 && RULE_LINE.test(last())) { lines.pop(); trim(); }

  const result = lines.join('\n');
  return result.trim() ? result : output;
}
